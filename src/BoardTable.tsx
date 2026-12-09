import type { PointerEvent } from "react";
import type { Action, Difficulty, LegalAction, PlayerView, PlayAction, Skill } from "./model.ts";
import type { BoardModel, Command, Page, Tableau, Target } from "./board/types.ts";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import {
  controls,
  effectHints,
  phases,
  playableCards,
  turnName,
  sameSet,
} from "./board/presentation.ts";
import { play, setSoundEnabled, soundEnabled, unlockAudio } from "./board/sound.ts";

// Canvas text is painted once into textures, so the display face must be ready first.
function fontsReady() {
  if (!document.fonts?.load) return Promise.resolve();
  const loads = Promise.all(
    ["400", "700", "900"].map((weight) => document.fonts.load(weight + " 24px Cinzel")),
  ).then(() => undefined);
  const timeout = new Promise<void>((resolve) => setTimeout(resolve, 2500));
  return Promise.race([loads, timeout]).catch(() => undefined);
}
function stored(key: string) {
  try {
    return localStorage.getItem("placement-tycoon:" + key) === "on";
  } catch {
    return false;
  }
}
function store(key: string, value: boolean) {
  try {
    localStorage.setItem("placement-tycoon:" + key, value ? "on" : "off");
  } catch {
    // Storage can be unavailable in private browsing; the setting still applies now.
  }
}

interface Props {
  game: PlayerView | null;
  options: LegalAction[];
  choose: (action: Action) => void;
  fast: boolean;
  toggleFast: () => void;
  difficulty: Difficulty;
  toggleDifficulty: () => void;
  autoPass: boolean;
  toggleAutoPass: () => void;
  autoEquip: boolean;
  toggleAutoEquip: () => void;
  save: () => void;
  start: () => void;
  quit: () => void;
  onPause: (value: boolean) => void;
  onReady: (value: boolean) => void;
}
interface Drag {
  x: number;
  y: number;
  originX: number;
  originY: number;
  id: number;
}
const empty: string[] = [];
export default function BoardTable({
  game,
  options,
  choose,
  fast,
  toggleFast,
  difficulty,
  toggleDifficulty,
  autoPass,
  toggleAutoPass,
  autoEquip,
  toggleAutoEquip,
  save,
  start,
  quit,
  onPause,
  onReady,
}: Props) {
  const host = useRef<HTMLDivElement>(null),
    renderer = useRef<Tableau | null>(null),
    drag = useRef<Drag | null>(null),
    dragged = useRef(false);
  const [status, setStatus] = useState<"loading" | "ready" | "fallback">("loading"),
    [targets, setTargets] = useState<Target[]>([]),
    [reading, setReading] = useState(""),
    [attempt, setAttempt] = useState(0);
  const [flat, setFlat] = useState(() => stored("flat")),
    [zoom, setZoom] = useState(false),
    [group, setGroup] = useState(0),
    [sound, setSound] = useState(soundEnabled);
  const [page, setPage] = useState<Page | null>(null),
    [index, setIndex] = useState(0);
  const [selection, setSelection] = useState<{ game: PlayerView; ids: string[] } | null>(null),
    [choiceState, setChoiceState] = useState<{
      game: PlayerView;
      skill: Skill;
      chosen: string[];
    } | null>(null),
    [buyState, setBuyState] = useState<{ game: PlayerView; id: string } | null>(null),
    [inspected, setInspected] = useState<string | null>(null);
  const selected = selection && selection.game === game ? selection.ids : empty,
    buying = buyState && buyState.game === game ? buyState.id : null;
  // The skill variants of the selected set, for the choice of cards or rank they need.
  const variants = useMemo(
    () =>
      options.filter(
        (a): a is PlayAction & { label: string } =>
          a.type === "play" && !!a.skill && sameSet(a.ids, selected),
      ),
    [options, selected],
  );
  const choice = useMemo(() => {
    if (!choiceState || choiceState.game !== game) return null;
    const own = variants.filter((a) => a.skill === choiceState.skill);
    return own.length
      ? { skill: choiceState.skill, need: own[0].chosen?.length ?? 1, chosen: choiceState.chosen }
      : null;
  }, [choiceState, game, variants]);
  const model = useMemo<BoardModel | null>(
    () =>
      game && {
        flat,
        zoom,
        group,
        page,
        index,
        fast,
        sound,
        selected,
        choice,
        buying,
        inspected,
        options,
        buttons: controls(game, options, selected, choice, buying),
        effects: effectHints(game, options, selected),
        playable: playableCards(game, options, selected),
        autoPass,
        autoEquip,
        variants: choice ? variants.filter((a) => a.skill === choice.skill) : [],
        swaps: buying
          ? options.filter(
              (a): a is Extract<LegalAction, { type: "reserve" }> =>
                a.type === "reserve" && a.id === buying,
            )
          : [],
      },
    [
      game,
      options,
      flat,
      zoom,
      group,
      page,
      index,
      fast,
      sound,
      selected,
      choice,
      variants,
      buying,
      inspected,
      autoPass,
      autoEquip,
    ],
  );
  useEffect(() => {
    let live = true;
    Promise.all([import("./tableau.ts"), fontsReady()])
      .then(([{ mountTableau }]) => {
        if (!live || !host.current) return;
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
    if (status !== "ready" || !renderer.current) return;
    try {
      if (game && model) renderer.current.update(game, model);
      else renderer.current.showTitle(page === "help" ? "help" : "title", difficulty);
    } catch (e) {
      console.error("3D盤面を描画できません", e);
      renderer.current.destroy();
      renderer.current = null;
      setStatus("fallback");
      onReady(false);
    }
  }, [game, model, page, status, onReady, difficulty]);
  function open(value: Page | null) {
    setPage(value);
    setIndex(0);
    onPause(Boolean(value));
  }
  // The round's banner closes itself after a few seconds, or at a tap or Enter.
  useEffect(() => {
    if (page !== "round") return;
    const timer = setTimeout(
      () => {
        setPage(null);
        onPause(false);
      },
      fast ? 1800 : 3200,
    );
    return () => clearTimeout(timer);
  }, [page, fast, onPause]);
  // Each round opens with a banner of its shared rules and contest, before the card draft. The
  // CPUs wait while the banner is up.
  const announced = useRef(0);
  useEffect(() => {
    if (!game) announced.current = 0;
    else if (game.phase === "market" && announced.current !== game.round) {
      announced.current = game.round;
      open("round");
    }
  });
  const shortcuts = useRef<(e: KeyboardEvent) => void>(() => {});
  // Whether focus last moved by pointer. A clicked button holds focus without being chosen.
  const pointed = useRef(false);
  // Enter confirms a chosen play or moves on from a summary, P passes in a match, and Escape
  // backs out one step. Buttons that end a phase early or restart still need a click.
  shortcuts.current = (e: KeyboardEvent) => {
    if (e.key === "Tab") pointed.current = false;
    if (e.altKey || e.ctrlKey || e.metaKey || status !== "ready") return;
    if (page === "round" && e.key === "Enter") {
      e.preventDefault();
      open(null);
      return;
    }
    if (e.key === "Escape") {
      if (page) open(null);
      else if (choice) activate({ ui: "cancelSkill" });
      else if (buying) activate({ ui: "cancelBuy" });
      else if (selected.length) activate({ ui: "clear" });
      else if (inspected) setInspected(null);
      return;
    }
    if (page || !game || !model) return;
    // A button reached with Tab keeps its own Enter.
    if (e.target instanceof HTMLButtonElement && !pointed.current) return;
    if (e.key === "Enter") {
      const primary = model.buttons.find(
        ({ primary, command: c }) =>
          primary &&
          (("type" in c && (c.type === "play" || c.type === "continue")) ||
            ("ui" in c && c.ui === "skill")),
      );
      if (primary) {
        e.preventDefault();
        activate(primary.command);
      }
    } else if ((e.key === "p" || e.key === "P") && game.phase === "match") {
      const pass = model.buttons.find((b) => "type" in b.command && b.command.type === "pass");
      if (pass) activate(pass.command);
    }
  };
  useEffect(() => {
    const key = (e: KeyboardEvent) => shortcuts.current(e);
    window.addEventListener("keydown", key);
    return () => window.removeEventListener("keydown", key);
  }, []);
  function activate(cmd?: Command) {
    if (!cmd || dragged.current) return;
    unlockAudio();
    play("pick" in cmd ? "select" : "click");
    if ("group" in cmd) {
      setGroup(cmd.group);
      return;
    }
    if ("pick" in cmd) {
      if (!game) return;
      if (choice && choiceState) {
        if (choice.skill === "Q") {
          // A Q bomber calls the rank of the hand card picked.
          const rank = game.players[0].hand.find((c) => c.id === cmd.pick)?.rank;
          const call = variants.find((a) => a.skill === "Q" && a.call === rank);
          if (call) {
            setChoiceState(null);
            choose(call);
          }
          return;
        }
        const chosen = choice.chosen.includes(cmd.pick)
          ? choice.chosen.filter((id) => id !== cmd.pick)
          : [...choice.chosen, cmd.pick].slice(-choice.need);
        setChoiceState({ ...choiceState, chosen });
        return;
      }
      const ids = selected.includes(cmd.pick)
        ? selected.filter((id) => id !== cmd.pick)
        : game.phase === "scout"
          ? [cmd.pick]
          : [...selected, cmd.pick];
      setSelection({ game, ids });
      return;
    }
    if ("type" in cmd) {
      setInspected(null);
      choose(cmd);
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
      case "difficulty":
        toggleDifficulty();
        break;
      case "autoPass":
        toggleAutoPass();
        break;
      case "autoEquip":
        toggleAutoEquip();
        break;
      case "flat":
        setFlat(!flat);
        store("flat", !flat);
        open(null);
        break;
      case "sound":
        setSoundEnabled(!sound);
        setSound(!sound);
        if (!sound) play("click");
        break;
      case "title":
        open(null);
        setSelection(null);
        setInspected(null);
        quit();
        break;
      case "zoom":
        setZoom(!zoom);
        open(null);
        break;
      case "clear":
        setSelection(null);
        break;
      case "skill":
        if (game) setChoiceState({ game, skill: cmd.skill, chosen: [] });
        break;
      case "cancelSkill":
        setChoiceState(null);
        break;
      case "buy":
        if (game) setBuyState({ game, id: cmd.id });
        break;
      case "cancelBuy":
        setBuyState(null);
        break;
      case "inspect":
        setInspected(inspected === cmd.id ? null : cmd.id);
        break;
      case "save":
        save();
        break;
      case "start":
        open(null);
        setSelection(null);
        setInspected(null);
        setGroup(0);
        start();
        break;
    }
  }
  function pointerDown(e: PointerEvent<HTMLElement>) {
    dragged.current = false;
    pointed.current = true;
    if (!zoom || page || (e.target instanceof Element && e.target.closest("button[data-front]")))
      return;
    drag.current = {
      x: e.clientX,
      y: e.clientY,
      originX: e.clientX,
      originY: e.clientY,
      id: e.pointerId,
    };
  }
  function pointerMove(e: PointerEvent<HTMLElement>) {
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
      aria-label={game ? "Placement Tycoon ゲーム卓" : "Placement Tycoon タイトルメニュー"}
      data-screen={game ? "game" : page === "help" ? "help" : "title"}
      data-phase={game?.phase}
      data-turn={game?.active}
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
          aria-describedby={!game || page ? "folio-copy" : undefined}
          aria-label={
            game ? (page ? "卓メニュー" : "ゲーム操作") : page ? "遊び方" : "タイトルメニュー"
          }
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
      {game && (
        <span className="sr" role="status" aria-live="polite">
          ラウンド{game.round}、{phases[game.phase][1]}、{turnName(game)}
          {game.phase === "match" &&
            "、場札 " + (game.match?.top?.cards.map((c) => c.id).join("、") || "なし")}
        </span>
      )}
      <span className="sr" id="folio-copy">
        {reading}
      </span>
      {status === "loading" && (
        <div className="notice" role="status">
          <div className="loader" aria-hidden="true">
            <span />
            <span />
            <span />
          </div>
          <p className="loader-title">Placement Tycoon</p>
          <p className="loader-copy">3Dのゲーム卓を準備中…</p>
        </div>
      )}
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
