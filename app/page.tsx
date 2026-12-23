"use client";

import { FormEvent, useEffect, useMemo, useState } from "react";
import { Checkbox, Drawer } from "antd";
import type { Activity, Match } from "@/lib/domain";
import { serviceForNextRally } from "@/lib/service";

const today = new Date().toISOString().slice(0, 10);
const DEVICE_STORAGE_KEY = "badminton_device_id";

function ensureClientDeviceId() {
  if (typeof window === "undefined") return "";
  const existing = window.localStorage.getItem(DEVICE_STORAGE_KEY);
  if (existing) return existing;
  const created = createClientUuid();
  window.localStorage.setItem(DEVICE_STORAGE_KEY, created);
  return created;
}

function createClientUuid() {
  if (typeof window !== "undefined" && typeof window.crypto?.randomUUID === "function") return window.crypto.randomUUID();
  if (typeof window !== "undefined" && typeof window.crypto?.getRandomValues === "function") {
    const bytes = new Uint8Array(16);
    window.crypto.getRandomValues(bytes);
    bytes[6] = (bytes[6] & 15) | 64;
    bytes[8] = (bytes[8] & 63) | 128;
    return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("").replace(/(.{8})(.{4})(.{4})(.{4})(.{12})/, "$1-$2-$3-$4-$5");
  }
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (character) => {
    const random = Math.floor(Math.random() * 16);
    const value = character === "x" ? random : (random & 3) | 8;
    return value.toString(16);
  });
}

async function api<T>(url: string, options?: RequestInit): Promise<T> {
  const deviceId = ensureClientDeviceId();
  const response = await fetch(url, { ...options, headers: { "Content-Type": "application/json", ...(deviceId ? { "X-Device-Id": deviceId } : {}), ...options?.headers } });
  const data = await response.json().catch(() => {
    throw new Error(`服务返回了无法读取的响应（HTTP ${response.status}），请稍后重试。`);
  });
  if (!response.ok) throw new Error(data.error ?? "操作失败");
  return data;
}

export default function Home() {
  const [activities, setActivities] = useState<Activity[]>([]);
  const [active, setActive] = useState<Activity | null>(null);
  const [notice, setNotice] = useState("");
  const [deviceId, setDeviceId] = useState("");
  const [showHistory, setShowHistory] = useState(false);

  async function refresh() { const currentDeviceId = ensureClientDeviceId(); setDeviceId(currentDeviceId); const data = await api<{ activities: Activity[] }>("/api/activities"); setActivities(data.activities); if (active) { const current = data.activities.find((item) => item.id === active.id); if (current) setActive(current); } }
  // The initial request synchronizes the page with the local server state.
  // eslint-disable-next-line react-hooks/set-state-in-effect, react-hooks/exhaustive-deps
  useEffect(() => { refresh().catch((error) => setNotice(error.message)); }, []);
  // The polling interval is tied to the selected activity and its status.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  useEffect(() => { if (!active || active.status === "COMPLETED") return; const timer = window.setInterval(() => refresh().catch(() => undefined), 2000); return () => window.clearInterval(timer); }, [active?.id, active?.status]);
  async function createActivity(event: FormEvent<HTMLFormElement>) { event.preventDefault(); const form = new FormData(event.currentTarget); try { const data = await api<{ activity: Activity }>("/api/activities", { method: "POST", body: JSON.stringify({ nickname: form.get("nickname"), name: form.get("name"), eventDate: form.get("eventDate"), defaultGames: Number(form.get("defaultGames")), appearancesPerPerson: Number(form.get("appearancesPerPerson")), courtCount: Number(form.get("courtCount")), matchMode: form.get("matchMode") }) }); setActivities((items) => [data.activity, ...items]); setActive(data.activity); event.currentTarget.reset(); setNotice("活动已创建"); } catch (error) { setNotice((error as Error).message); } }
  async function joinActivity(event: FormEvent<HTMLFormElement>) { event.preventDefault(); const form = new FormData(event.currentTarget); try { const data = await api<{ activity: Activity }>("/api/activities/join", { method: "POST", body: JSON.stringify({ inviteCode: form.get("inviteCode"), nickname: form.get("nickname") }) }); setActive(data.activity); await refresh(); setNotice("已加入活动"); } catch (error) { setNotice((error as Error).message); } }
  if (active) return <ActivityView activity={active} deviceId={deviceId} onBack={() => setActive(null)} onRefresh={refresh} notice={notice} setNotice={setNotice} />;
  if (showHistory) return <HistoryView onBack={() => setShowHistory(false)} onSelect={setActive} />;
  return <main className="shell"><header className="topbar"><div className="brand-mark">羽</div><div><p className="eyebrow">COURT LOG</p><h1>流星羽活动簿</h1></div><button className="history-link" onClick={() => setShowHistory(true)}>活动历史 ↗</button><span className="live-dot">本地模式</span></header>{notice && <div className="notice">{notice}</div>}<section className="workspace-grid"><form className="panel form-panel" onSubmit={createActivity}><div className="panel-heading"><div><h3>创建新活动</h3><p>你会成为这场活动的组织者，也会参加随机对局。</p></div></div><label>你的昵称<input name="nickname" placeholder="例如：小林" required /></label><label>活动名称<input name="name" placeholder="例如：周日午后场" required /></label><label>活动日期<input name="eventDate" type="date" defaultValue={today} required /></label><label>每场局数<select name="defaultGames" defaultValue="3"><option value="1">1 局</option><option value="2">2 局</option><option value="3">3 局</option><option value="4">4 局</option><option value="5">5 局</option></select></label><label>对抗模式<select name="matchMode" defaultValue="SINGLES"><option value="SINGLES">单打</option><option value="DOUBLES">双打</option></select></label><label>每人出场场数<input name="appearancesPerPerson" type="number" min="1" max="20" defaultValue="2" required /></label><label>球场数<input name="courtCount" type="number" min="1" max="20" defaultValue="1" required /></label><button className="button primary" type="submit">创建活动</button></form><form className="panel form-panel join-panel" onSubmit={joinActivity}><div className="panel-heading"><div><h3>加入活动</h3><p>输入组织者分享的 6 位邀请码。</p></div></div><label>你的昵称<input name="nickname" placeholder="例如：小林" required /></label><label>活动邀请码<input name="inviteCode" inputMode="numeric" maxLength={6} placeholder="000000" required /></label><button className="button secondary" type="submit">加入活动</button></form></section><section className="recent"><div className="section-title"><h3>最近活动</h3><span>{activities.length} 场</span></div>{activities.length === 0 ? <div className="empty">还没有活动。创建第一场，开始记录。</div> : <div className="activity-list">{activities.map((item) => <button key={item.id} className="activity-row" onClick={() => setActive(item)}><span className="activity-date">{item.eventDate.replaceAll("-", ".")}</span><span className="activity-name">{item.name}</span><span className={`status ${item.status.toLowerCase()}`}>{item.status === "COMPLETED" ? "已结束" : item.status === "ACTIVE" ? "进行中" : "准备中"}</span><span className="arrow">↗</span></button>)}</div>}</section></main>;
}

function HistoryView({ onBack, onSelect }: { onBack: () => void; onSelect: (activity: Activity) => void }) {
  const [records, setRecords] = useState<Activity[]>([]);
  const [loading, setLoading] = useState(true);
  useEffect(() => { api<{ records: Activity[] }>("/api/history").then((data) => setRecords(data.records)).finally(() => setLoading(false)); }, []);
  return <main className="shell"><header className="topbar"><button className="back" onClick={onBack}>← 返回</button><div><p className="eyebrow">ARCHIVE</p><h1>活动历史</h1></div><span className="live-dot">本地记录</span></header><section className="history-intro"><p className="eyebrow lime">PAST MATCHES</p><h2>每一场，<em>都值得回看。</em></h2><p>结束后的活动会保存为本地 JSON 记录。你可以重新打开查看对局详情。</p></section>{loading ? <div className="empty">正在读取活动记录…</div> : records.length === 0 ? <div className="empty">还没有已结束的活动。</div> : <div className="history-list">{records.map((record) => <button className="history-card" key={record.id} onClick={() => onSelect(record)}><div><span className="activity-date">{record.eventDate.replaceAll("-", ".")}</span><h3>{record.name}</h3><p>{record.matches.length} 场对局　{record.members.length} 位成员</p></div><div className="history-result"><strong>{record.matches.filter((match) => match.status === "COMPLETED").length}</strong><span>已完成</span><b>↗</b></div></button>)}</div>}</main>;
}

function ActivityView({ activity, deviceId, onBack, onRefresh, notice, setNotice }: { activity: Activity; deviceId: string; onBack: () => void; onRefresh: () => Promise<void>; notice: string; setNotice: (value: string) => void }) {
  const [busy, setBusy] = useState(false);
  const [selectedId, selectMatch] = useState<string | null>(null);
  const [appearancesPerPerson, setAppearancesPerPerson] = useState(activity.appearancesPerPerson ?? 1);
  const [courtCount, setCourtCount] = useState(activity.courtCount ?? 1);
  const [refereeIds, setRefereeIds] = useState<string[]>(activity.refereeIds ?? []);
  const [refereeDrawerOpen, setRefereeDrawerOpen] = useState(false);
  const isOwner = activity.ownerId === deviceId; const minimumMembers = activity.matchMode === "DOUBLES" ? 4 : 2;
  const canScore = isOwner || (activity.refereeIds ?? []).includes(deviceId);
  const nameMap = useMemo(() => new Map(activity.members.map((member) => [member.id, member.nickname])), [activity.members]);
  async function action(body: Record<string, unknown>) {
    setBusy(true);
    try { await api<{ activity: Activity }>(`/api/activities/${activity.id}`, { method: "POST", body: JSON.stringify(body) }); setNotice("已保存"); await onRefresh(); return true; }
    catch (error) { setNotice((error as Error).message); }
    finally { setBusy(false); }
  }
  async function finish() {
    const unfinished = activity.matches.some((match) => match.status !== "COMPLETED");
    const force = unfinished && window.confirm("仍有未完成对局，是否强制结束活动？");
    if (unfinished && !force) return;
    await action({ action: "finishActivity", force, reason: force ? "组织者提前结束" : null });
  }
  const selected = activity.matches.find(match => match.id === selectedId);
  if (selected) return (
    <main className="shell board-shell">
      <header className="topbar">
        <button className="back" onClick={() => selectMatch(null)}>← 返回赛程</button>
        <h1>{activity.name} · 第 {selected.round ?? 1} 轮 · 球场 {selected.courtNumber ?? 1}</h1>
      </header>
      {notice && <p role="status" className="notice">{notice}</p>}
      <Scoreboard key={selected.id} match={selected} nameMap={nameMap} onAction={action} busy={busy}
        canScore={canScore && activity.status !== "COMPLETED" && ["PENDING", "IN_PROGRESS"].includes(selected.status)} />
    </main>
  );
  const rounds = Array.from(new Set(activity.matches.map(match => match.round ?? 1))).sort((a, b) => a - b);
  return <main className="shell"><header className="topbar"><button className="back" onClick={onBack}>← 返回</button><div><p className="eyebrow">{activity.eventDate.replaceAll("-", ".")}</p><h1>{activity.name}</h1></div><span className={`status ${activity.status.toLowerCase()}`}>{activity.status === "COMPLETED" ? "已结束" : activity.status === "ACTIVE" ? "进行中" : "准备中"}</span></header>{notice && <div className="notice">{notice}</div>}<section className="activity-hero"><div><p className="eyebrow lime">活动邀请码</p><div className="invite-code">{activity.inviteCode}</div><p>每人 {activity.appearancesPerPerson ?? "—"} 场 · {activity.courtCount ?? 1} 片场地 · {activity.matchMode === "DOUBLES" ? "双打" : "单打"}</p></div><div className="summary"><strong>{activity.matches.length} / {activity.totalMatchCount || "—"}</strong><span>场对局</span><strong>{activity.members.length}</strong><span>位成员</span></div></section><section className="activity-grid"><div className="panel"><div className="section-title"><h3>已加入成员</h3><span>{activity.members.length} 人</span></div><div className="member-list">{activity.members.map((member, index) => <div className="member-row" key={member.id}><span className="member-index">{String(index + 1).padStart(2, "0")}</span><strong>{member.nickname}</strong><span>{member.role === "OWNER" ? "组织者" : "参与者"}</span></div>)}</div>{isOwner && activity.status !== "COMPLETED" && <div className="referee-picker"><button className="button" type="button" onClick={() => setRefereeDrawerOpen(true)}>指定裁判</button><div className="referee-summary">{refereeIds.length ? refereeIds.map(id => nameMap.get(id) ?? "未知成员").join("，") : "暂未指定裁判"}</div><Drawer title="指定裁判" placement="bottom" open={refereeDrawerOpen} onClose={() => setRefereeDrawerOpen(false)} height="auto"><div className="referee-drawer-content"><Checkbox.Group className="referee-options" value={refereeIds} onChange={values => setRefereeIds(values.map(String))} options={activity.members.filter(member => member.role === "PARTICIPANT").map(member => ({ label: member.nickname, value: member.id }))} /><small>已选择 {refereeIds.length} 位裁判</small><button className="button primary" type="button" disabled={busy} onClick={async () => { if (await action({ action: "updateReferees", refereeIds })) setRefereeDrawerOpen(false); }}>完成并保存</button></div></Drawer></div>}</div><div className="panel"><div className="section-title"><h3>比赛赛程</h3><span>每场 {activity.defaultGames} 局</span></div>{isOwner && activity.status !== "COMPLETED" && <div className="schedule-settings"><label>每人出场<input type="number" min="1" max="20" value={appearancesPerPerson} onChange={event => setAppearancesPerPerson(Number(event.target.value))} /></label><label>球场数<input type="number" min="1" max="20" value={courtCount} onChange={event => setCourtCount(Number(event.target.value))} /></label><button className="button primary generate-button" disabled={busy || activity.members.length < minimumMembers} onClick={() => action({ action: "generateMatches", appearancesPerPerson, courtCount })}>{activity.matches.length ? "调整并重新生成" : "生成对局"}</button></div>}{activity.members.length < minimumMembers && <div className="empty compact">至少需要 {minimumMembers} 位成员才能生成对局。</div>}{activity.matches.length === 0 && activity.members.length >= minimumMembers && <div className="empty compact">成员到齐后，点击上方按钮随机编排。</div>}{rounds.map(round => <div className="round-group" key={round}><div className="section-title"><h4>第 {round} 轮</h4><span>{activity.matches.filter(match => (match.round ?? 1) === round).length} 片场地</span></div>{activity.matches.filter(match => (match.round ?? 1) === round).map(match => <button className="fixture" data-live={match.status === "IN_PROGRESS"} key={match.id} onClick={() => { setNotice(""); selectMatch(match.id); }}><span>球场 {match.courtNumber ?? 1}</span><strong>{sideNames(match, nameMap).join(" vs ")}</strong><span>{statusText[match.status]} · {match.games.map(game => `${game.teamAScore}-${game.teamBScore}`).join(" / ") || "0-0"} ›</span></button>)}</div>)}</div></section>{isOwner && activity.status !== "COMPLETED" && <button className="finish-button" onClick={finish}>结束本场活动</button>}</main>;
}

const statusText = { PENDING: "待开始", IN_PROGRESS: "进行中", COMPLETED: "已完成", CANCELLED: "已取消" };

function sideNames(match: Match, names: Map<string, string>) {
  return [match.playerAIds ?? [match.playerAId], match.playerBIds ?? [match.playerBId]]
    .map(side => side.map(id => names.get(id) ?? "未知成员").join(" / "));
}

function Scoreboard({ match, nameMap, onAction, busy, canScore }: {
  match: Match; nameMap: Map<string, string>; busy: boolean; canScore: boolean;
  onAction: (body: Record<string, unknown>) => Promise<boolean | undefined>;
}) {
  const [sideAName, sideBName] = sideNames(match, nameMap);
  const sides = [match.playerAIds ?? [match.playerAId], match.playerBIds ?? [match.playerBId]];
  const [chosenServer, chooseServer] = useState("");
  const [chosenReceiver, chooseReceiver] = useState("");
  const { gameNumber, serverId, receiver, serverOptions, receiving, opening } =
    serviceForNextRally(match, chosenServer, chosenReceiver);
  const [scoreA, setScoreA] = useState("");
  const [scoreB, setScoreB] = useState("");
  const completed = match.games.filter(game => game.status === "COMPLETED");
  const game = match.games.find(item => item.number === gameNumber);
  const pointMode = match.scoreEvents.length > 0;
  const manualMode = !pointMode && completed.length > 0;
  const rallies = match.games.map((game, index) => {
    const start = match.games.slice(0, index).reduce((n, g) => n + g.teamAScore + g.teamBScore, 0);
    return { game, events: match.scoreEvents.slice(start, start + game.teamAScore + game.teamBScore) };
  });
  return (
    <section className="panel board">
      <div className="section-title"><h3>第 {gameNumber} 局</h3><span>{statusText[match.status]} · 共 {match.plannedGames} 局</span></div>
      <div className="board-sides">
        {sides.map((side, index) => (
          <div className="board-side" key={side[0]}>
            <h2>{side.map(id => <span key={id}>{nameMap.get(id)}{!manualMode && match.status !== "COMPLETED" && id === serverId && <small>发球</small>}</span>)}</h2>
            <strong>{(index === 0 ? game?.teamAScore : game?.teamBScore) ?? 0}</strong>
            {canScore && !manualMode && <button className="button primary" disabled={busy}
              aria-label={(index === 0 ? sideAName : sideBName) + " 加一分"}
              onClick={async () => { if (await onAction({ action: "score", matchId: match.id, sideId: side[0], serverId, openingReceiverId: receiver, rallyCount: match.scoreEvents.length })) { chooseServer(""); chooseReceiver(""); } }}>+1</button>}
          </div>
        ))}
      </div>
      <p className="game-score">局分　{completed.filter(g => g.winnerTeamId === match.playerAId).length} : {completed.filter(g => g.winnerTeamId === match.playerBId).length}</p>
      {canScore && !manualMode && <div className="board-tools">{opening ? <>
        <label>本局首发球人<select disabled={busy} value={serverId} onChange={e => { chooseServer(e.target.value); chooseReceiver(""); }}>
          {serverOptions.map(id => <option key={id} value={id}>{nameMap.get(id)}</option>)}</select></label>
        {receiving.length > 1 && <label>本局首接发球人<select disabled={busy} value={receiver} onChange={e => chooseReceiver(e.target.value)}>
          {receiving.map(id => <option key={id} value={id}>{nameMap.get(id)}</option>)}</select></label>}
        </> : <span>下一球由 {nameMap.get(serverId)} 发球</span>}
        <button className="button" disabled={busy || !pointMode} onClick={async () => { if (await onAction({ action:"undo", matchId:match.id })) chooseServer(""); }}>撤销上一分</button></div>}
      {canScore && !pointMode && <details><summary>直接录入本局比分</summary><div className="final-score-form">
        <span className="score-tip">第 {gameNumber} 局</span>
        <input aria-label={sideAName + "得分"} placeholder={sideAName} inputMode="numeric" value={scoreA} onChange={e => setScoreA(e.target.value)} /> :
        <input aria-label={sideBName + "得分"} placeholder={sideBName} inputMode="numeric" value={scoreB} onChange={e => setScoreB(e.target.value)} />
        <button className="button small" disabled={busy || !scoreA.trim() || !scoreB.trim()} onClick={async () => {
          if (await onAction({ action:"recordGameScore", matchId:match.id, scoreA, scoreB })) { setScoreA(""); setScoreB(""); }
        }}>{gameNumber === match.plannedGames ? "完成对局" : "下一局"}</button>
      </div></details>}
      {completed.map(g => <p className="game-score" key={g.number}>第 {g.number} 局　{g.teamAScore} : {g.teamBScore}</p>)}
      {pointMode && <details><summary>逐分记录（{match.scoreEvents.length} 回合）</summary><div className="point-history">
        {rallies.map(({game, events}) => <div className="point-game" key={game.number}><p>第 {game.number} 局</p><div className="point-grid">
          {sides.map((side,i) => <div className="point-row" key={side[0]}><span className="point-name">{i === 0 ? sideAName : sideBName}</span>
            {events.map((e,j) => <span key={j} className={"point-cell " + (e.sideId === side[0] ? "point-hit" : "")} />)}</div>)}
          <div className="point-row"><span className="point-name">发球人</span>{events.map((e,j) => <span className="point-server" key={j}>{nameMap.get(e.serverId ?? "") ?? "—"}</span>)}</div>
        </div></div>)}
      </div></details>}
    </section>
  );
}





