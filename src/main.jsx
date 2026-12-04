import React, { useEffect, useMemo, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { suits, ranks } from "./market.js";
import { skills, rules, factions, score, marketOffers, strategyOffers } from "./economy.js";
import { newGame, actions, playerView, cpuAction, transition, advanceCPU } from "./game.js";
import "./style.css";

import BoardTable from "./BoardTable.jsx";
const suitNames = ["スペード", "ハート", "クラブ", "ダイヤ"];
const red = (suit) => (suit === "♥" || suit === "♦" ? "red" : "");
const phases = {
  market: ["Card Market", "カード確保", "ワーカーを配置して、手札に加えるカードを選びましょう。"],
  contract: ["Contracts", "主契約", "このラウンドの個人効果を選びます。"],
  dealt: ["Your Hand", "手札配布", "確保した札を含む13枚の手札を確認してください。"],
  scout: ["Intelligence", "偵察・交換", "手札と未配布の札を1枚交換できます。"],
  strategy: [
    "Strategy Board",
    "戦略配置",
    "残りのワーカーを使い、資金・能力・勝利点を獲得しましょう。",
  ],
  equip: ["Loadout", "スキル装備", "今回の試合で使うスキルの組み合わせを選んでください。"],
  match: ["Card Table", "大富豪", "場に出せる組み合わせを選んでください。"],
  settlement: ["Settlement", "試合の精算", "順位賞金と連敗ボーナスを受け取ります。"],
  finished: ["Final Scores", "最終結果", "配置VPと現在保持している同盟VPの合計で決まります。"],
};

function Card({ card, caption, onClick, disabled = false }) {
  const body = (
    <>
      <span className="corner">{card.rank}</span>
      <span className="pip">{card.suit}</span>
      <span className="value">{caption}</span>
    </>
  );
  return onClick ? (
    <button
      className={"playing " + red(card.suit)}
      onClick={onClick}
      disabled={disabled}
      aria-label={card.id + " " + caption}
    >
      {body}
    </button>
  ) : (
    <div className={"playing " + red(card.suit)}>{body}</div>
  );
}
function Hand({ cards }) {
  return (
    <div className="hand-strip" aria-label="自分の手札">
      {cards
        .slice()
        .sort((a, b) => ranks.indexOf(a.rank) - ranks.indexOf(b.rank))
        .map((c) => (
          <b key={c.id} className={red(c.suit)}>
            {c.suit}
            {c.rank}
          </b>
        ))}
    </div>
  );
}
function MovePicker({ options, onChoose }) {
  const plays = options.filter((a) => a.type === "play");
  const [selected, setSelected] = useState("");
  const available = plays.filter((a) => a.label === selected);
  return (
    <>
      <div className="choices">
        {plays
          .filter((a) => !a.skill)
          .map((a) => (
            <button
              key={a.label}
              aria-pressed={selected === a.label}
              onClick={() => setSelected(a.label)}
            >
              {a.label}
            </button>
          ))}
      </div>
      {available.length > 0 && (
        <div className="action">
          {available.map((a) => (
            <button key={a.gift ?? a.skill ?? "normal"} onClick={() => onChoose(a)}>
              {a.skill
                ? skills[a.skill] + (a.gift ? "・" + a.gift + "を渡す" : "")
                : "そのまま出す"}
            </button>
          ))}
        </div>
      )}
      {options.some((a) => a.type === "pass") && (
        <div className="action">
          <small>
            {!plays.length ? "出せる札がありません。" : "パスすると場が流れるまで待機します。"}
          </small>
          <button onClick={() => onChoose({ type: "pass" })}>パス</button>
        </div>
      )}
    </>
  );
}
function App() {
  const [game, setGame] = useState(() => newGame());
  const [fast, setFast] = useState(false);
  const [history, setHistory] = useState([]);
  const [suit, setSuit] = useState(suits[0]);
  const dialog = useRef(null);
  const s = useMemo(() => playerView(game, 0), [game]),
    p = s.players[0],
    phase = s.phase,
    [title, label] = phases[phase];
  const cpuTurn = game.active !== 0;
  useEffect(() => {
    if (!cpuTurn || game.phase === "finished") return;
    const timer = setTimeout(
      () =>
        setGame((current) => {
          if (current !== game) return current;
          return fast
            ? advanceCPU(current)
            : transition(current, cpuAction(playerView(current, current.active)));
        }),
      fast ? 0 : game.phase === "match" ? 650 : 420,
    );
    return () => clearTimeout(timer);
  }, [game, cpuTurn, fast]);
  const options = cpuTurn ? [] : actions(s);
  const choose = (a) => {
    const next = transition(game, a, 0);
    if (next !== game) {
      setHistory([...history, a]);
      setGame(next);
    }
  };
  const ranking = s.players
    .map((p, id) => ({ id, name: p.name, vp: score(s, id) }))
    .sort((a, b) => b.vp - a.vp);
  function downloadReplay() {
    const url = URL.createObjectURL(
      new Blob([JSON.stringify({ version: 1, seed: game.seed, actions: history })], {
        type: "application/json",
      }),
    );
    const link = document.createElement("a");
    link.href = url;
    link.download = "placement-tycoon-replay.json";
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
  return (
    <>
      <header>
        <div className="wrap flex items-center justify-between">
          <div className="brand">
            <b>♛</b> Placement Tycoon
          </div>
          <button className="rules" onClick={() => dialog.current.showModal()}>
            ⓘ　遊び方
          </button>
        </div>
      </header>
      <main className="wrap">
        <BoardTable
          game={s}
          options={options}
          label={label}
          choose={choose}
          fast={fast}
          toggleFast={() => setFast(!fast)}
        />
        <div className="layout">
          <section className="panel market">
            <details
              className="action-list"
              key={phase}
              open={["contract", "scout", "equip", "finished"].includes(phase)}
            >
              <summary>
                操作パネル <small>{label}</small>
              </summary>
              <fieldset disabled={cpuTurn}>
                <div className="section-head">
                  <div>
                    <div className="eyebrow">{title.toUpperCase()}</div>
                    <h2>{label}</h2>
                  </div>
                  <span className="phase">
                    {phase === "finished" ? "終了" : "●　" + s.players[s.active].name + "の席"}
                  </span>
                </div>
                {phase === "market" && (
                  <>
                    <div className="filters">
                      {suits.map((item, i) => (
                        <button
                          data-active={suit === item}
                          aria-pressed={suit === item}
                          onClick={() => setSuit(item)}
                          key={item}
                        >
                          <strong className={red(item)}>{item}</strong>
                          {suitNames[i]}
                        </button>
                      ))}
                    </div>
                    <div className="grid-cards">
                      {marketOffers(s)
                        .filter((o) => o.card.suit === suit)
                        .map((o) => (
                          <Card
                            key={o.id}
                            card={o.card}
                            caption={o.owner ?? o.cost + " G"}
                            disabled={!o.enabled}
                            onClick={() => choose({ type: "reserve", id: o.id })}
                          />
                        ))}
                    </div>
                    <div className="action">
                      <small>確保1枚につきワーカー1人を使います。</small>
                      <button onClick={() => choose({ type: "pass" })}>
                        確保を終えて配布へ　→
                      </button>
                    </div>
                  </>
                )}
                {phase === "dealt" && (
                  <div className="grid-cards">
                    {p.hand.map((c) => (
                      <Card
                        key={c.id}
                        card={c}
                        caption={p.reserved.some((r) => r.id === c.id) ? "確保札" : "配布札"}
                      />
                    ))}
                  </div>
                )}
                {["scout", "strategy", "equip", "match"].includes(phase) && <Hand cards={p.hand} />}
                {phase === "strategy" && (
                  <>
                    {[
                      ["経済と勝利点", 0, 6],
                      ["共有ルールと個人スキル", 6, 14],
                      ["派閥支援・外交・得点", 14],
                    ].map(([name, start, end]) => (
                      <details open={start === 0} key={name}>
                        <summary>{name}</summary>
                        <div className="choices">
                          {strategyOffers(s)
                            .slice(start, end)
                            .map((o) => (
                              <button
                                key={o.id}
                                disabled={!options.some((a) => a.id === o.id)}
                                onClick={() => choose({ type: "place", id: o.id })}
                              >
                                {o.label}
                                <small>
                                  {o.cost}G{o.points ? " → " + o.points + "VP" : ""}
                                  {o.income ? " → +" + o.income + "G" : ""} ・ 残り
                                  {o.capacity - o.used}枠{" "}
                                  {(s.occupied[o.space] ?? [])
                                    .map((id) => s.players[id].name)
                                    .join("・")}
                                </small>
                              </button>
                            ))}
                        </div>
                      </details>
                    ))}
                    <div className="action">
                      <small>残りワーカー {p.workers}人</small>
                      <button onClick={() => choose({ type: "pass" })}>戦略配置を終える</button>
                    </div>
                  </>
                )}
                {phase === "match" && (
                  <>
                    <div className="table-state">
                      <small>場のカード</small>
                      <strong>{s.match.top?.cards.map((c) => c.id).join("　") ?? "空の場"}</strong>
                      <small>
                        {s.match.revolution ? "革命中" : "通常"} /{" "}
                        {s.match.back ? "11バック中" : "バックなし"} / {s.match.lock ?? "縛りなし"}{" "}
                        / {s.match.direction === 1 ? "時計回り" : "反時計回り"}
                      </small>
                      <small>
                        パス済み　
                        {s.match.passed.map((i) => s.players[i].name).join("・") || "なし"}
                      </small>
                    </div>
                    <MovePicker key={s.log.length} options={options} onChoose={choose} />
                  </>
                )}
                {phase === "settlement" && (
                  <ol className="scores">
                    {s.receipts.map((r, i) => (
                      <li key={r.id}>
                        <strong>
                          {i + 1}位　{s.players[r.id].name}
                        </strong>
                        <span>
                          賞金 {r.base}G ＋ 連敗 {r.bonus}G
                        </span>
                      </li>
                    ))}
                  </ol>
                )}
                {["contract", "dealt", "scout", "equip", "settlement"].includes(phase) && (
                  <div className="choices">
                    {options.map((a, i) => (
                      <button key={i} onClick={() => choose(a)}>
                        {phase === "equip" && a.ids.length
                          ? a.ids.map((id) => skills[id]).join("・")
                          : a.label}
                      </button>
                    ))}
                  </div>
                )}
                {phase === "finished" && (
                  <>
                    <h3 className="winner">
                      {ranking
                        .filter((r) => r.vp === ranking[0].vp)
                        .map((r) => r.name)
                        .join("・")}{" "}
                      の優勝
                    </h3>
                    <ol className="scores">
                      {ranking.map((r) => (
                        <li key={r.id}>
                          <strong>{r.name}</strong>
                          <span>{r.vp} VP</span>
                        </li>
                      ))}
                    </ol>
                    <div className="action">
                      <button onClick={downloadReplay}>リプレイを保存</button>
                      <button
                        onClick={() => {
                          setHistory([]);
                          setGame(newGame());
                          setSuit(suits[0]);
                        }}
                      >
                        最初から遊ぶ
                      </button>
                    </div>
                  </>
                )}
              </fieldset>
            </details>
          </section>
          <aside className="panel">
            <details>
              <summary>プレイヤー情報</summary>
              <h2>あなたの席</h2>
              <div className="stats">
                <div>
                  <small>所持金</small>
                  <strong>
                    {p.gold}
                    <i> G</i>
                  </strong>
                </div>
                <div>
                  <small>ワーカー</small>
                  <strong>
                    {p.workers}
                    <i> / {p.totalWorkers}</i>
                  </strong>
                </div>
              </div>
              <h3>配置順</h3>
              <p className="note">{s.order.map((id) => s.players[id].name).join(" → ")}</p>
              <h3>共有ルール</h3>
              <p className="note">{s.rules.map((r) => rules[r]).join("・") || "基本ルール"}</p>
              {s.pool.some(Boolean) && (
                <p className="note">未配布札　{s.pool.map((c) => c?.id ?? "非公開").join("・")}</p>
              )}
              {s.players.map((p, i) => (
                <details key={p.name} open={i === 0}>
                  <summary>
                    {p.name}　{score(s, i)} VP
                  </summary>
                  <div className="note">
                    {p.gold}G ／ ワーカー {p.workers}人{p.upgrade ? "（次回増員）" : ""} ／ 手札{" "}
                    {p.count}枚<br />
                    配置 {p.vp} VP ＋ 同盟 {score(s, i) - p.vp} VP
                    <br />
                    投資 {p.investments}件 ／ {p.streak}連敗
                    <br />
                    確保　{p.reserved.map((c) => c.id).join(" ") || "なし"}
                    <br />
                    主契約　{factions[p.contract] ?? "なし"}
                    <br />
                    所有　{p.skills.map((k) => skills[k]).join("・") || "なし"}
                    <br />
                    装備　{p.equipped.map((k) => skills[k]).join("・") || "なし"}
                  </div>
                </details>
              ))}
            </details>
          </aside>
        </div>
        <section className="panel lower">
          <details>
            <summary>派閥と同盟</summary>
            <div className="faction-scroll">
              <table>
                <thead>
                  <tr>
                    <th>派閥</th>
                    {s.players.map((p) => (
                      <th key={p.name}>{p.name}</th>
                    ))}
                    <th>同盟</th>
                    <th>共有効果</th>
                  </tr>
                </thead>
                <tbody>
                  {factions.map((name, f) => (
                    <tr key={f}>
                      <th>{name}</th>
                      {s.players.map((p) => (
                        <td key={p.name}>{p.influence[f]}</td>
                      ))}
                      <td>{s.players[s.allies[f]]?.name ?? "なし"}</td>
                      <td>
                        {s.shared[f]
                          ? "有効"
                          : s.players.reduce((n, p) => n + p.influence[f], 0) >= 6
                            ? "次回解禁"
                            : "未解禁"}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </details>
          <details>
            <summary>行動履歴</summary>
            <ol className="history">
              {s.log
                .slice()
                .reverse()
                .map((line, i) => (
                  <li key={i}>{line}</li>
                ))}
            </ol>
          </details>
        </section>
      </main>
      <dialog ref={dialog}>
        <h2>遊び方</h2>
        <p>4人で15ラウンドを遊び、最終VPが最も高い人が優勝します。同点は共同優勝です。</p>
        <p>
          配布前にカードを確保し、手札を見て残りのワーカーを銀行・投資・派閥・スキル・VPなどに配置します。派閥の首位が持つ同盟は2VPです。
        </p>
        <p>
          大富豪は同じ枚数でより強い札を重ねます。通常は3が最弱、2が最強です。パスすると場が流れるまで待ちます。順位賞金は次のラウンドに持ち越します。
        </p>
        <button onClick={() => dialog.current.close()}>閉じる</button>
      </dialog>
    </>
  );
}
createRoot(document.getElementById("root")).render(<App />);
