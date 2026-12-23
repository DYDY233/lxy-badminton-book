import { randomInt, randomUUID } from "node:crypto";
import { copyFile, readdir } from "node:fs/promises";
import path from "node:path";
import { Activity, Game, Match, Team } from "@/lib/domain";
import { deviceAccountsPath, ensureDataDirectories, readJsonFile, writeJsonAtomically } from "@/lib/storage/json-store";
import { recordActivityPath } from "@/lib/storage/json-store";

const activityIndexPath = path.join(process.cwd(), "data", "system", "activities.json");
const activityLocks = new Map<string, Promise<unknown>>();
const recordsRoot = path.join(process.cwd(), "data", "records");

type DeviceAccount = { id: string; nickname: string | null; tokenHash: string; createdAt: string; lastSeenAt: string };

function activityPath(id: string) {
  return path.join(process.cwd(), "data", "live", `${id}.json`);
}

export async function listAllActivities() {
  const ids = await readJsonFile<string[]>(activityIndexPath, []);
  const activities = await Promise.all(ids.map((id) => getActivity(id)));
  return activities.filter((activity): activity is Activity => Boolean(activity));
}

export async function listActivitiesForDevice(deviceId: string) {
  const ids = await readJsonFile<string[]>(activityIndexPath, []);
  const activities = await Promise.all(ids.map((id) => getActivity(id)));
  return activities.filter((activity): activity is Activity => Boolean(activity && activity.members.some((member) => member.deviceId === deviceId)));
}

export async function listRecordsForDevice(deviceId: string) {
  await ensureDataDirectories();
  const filenames = await readdir(recordsRoot);
  const records = await Promise.all(filenames.filter((filename) => filename.endsWith(".json")).map((filename) => readJsonFile<Activity | null>(path.join(recordsRoot, filename), null)));
  return records.filter((activity): activity is Activity => Boolean(activity && activity.members.some((member) => member.deviceId === deviceId)));
}

export async function getActivity(id: string) {
  return readJsonFile<Activity | null>(activityPath(id), null);
}

export async function withActivityLock<T>(id: string, operation: () => Promise<T>) {
  const previous = activityLocks.get(id) ?? Promise.resolve();
  const current = previous.then(operation, operation);
  activityLocks.set(id, current);
  try {
    return await current;
  } finally {
    if (activityLocks.get(id) === current) activityLocks.delete(id);
  }
}

async function saveActivity(activity: Activity) {
  await ensureDataDirectories();
  await writeJsonAtomically(activityPath(activity.id), activity);
}

async function addActivityIndex(id: string) {
  const ids = await readJsonFile<string[]>(activityIndexPath, []);
  if (!ids.includes(id)) await writeJsonAtomically(activityIndexPath, [...ids, id]);
}

export async function createActivity(input: { name: string; eventDate: string; defaultGames: 1 | 2 | 3 | 4 | 5; totalMatchCount: number; appearancesPerPerson?: number; courtCount?: number; matchMode: "SINGLES" | "DOUBLES"; ownerId: string; nickname: string }) {
  const now = new Date().toISOString();
  const activity: Activity = {
    id: randomUUID(),
    name: input.name,
    eventDate: input.eventDate,
    status: "DRAFT",
    ownerId: input.ownerId,
    inviteCode: `${randomInt(100000, 1000000)}`,
    defaultGames: input.defaultGames,
    totalMatchCount: input.totalMatchCount,
    appearancesPerPerson: input.appearancesPerPerson,
    courtCount: input.courtCount ?? 1,
    matchMode: input.matchMode,
    members: [{ id: randomUUID(), deviceId: input.ownerId, nickname: input.nickname || "组织者", role: "OWNER", joinedAt: now }],
    teams: [],
    matches: [],
    createdAt: now,
    updatedAt: now,
    finishedAt: null,
    finishReason: null,
  };
  await saveActivity(activity);
  await addActivityIndex(activity.id);
  return activity;
}

export async function joinActivity(activity: Activity, deviceId: string, nickname: string) {
  return withActivityLock(activity.id, async () => {
    const latest = await getActivity(activity.id);
    if (!latest) throw new Error("活动不存在");
    if (latest.members.some(member => member.deviceId === deviceId)) return latest;
    latest.members.push({ id: randomUUID(), deviceId, nickname: nickname || "新成员", role: "PARTICIPANT", joinedAt: new Date().toISOString() });
    return updateActivity(latest);
  });
}

export async function updateActivity(activity: Activity) {
  const next = { ...activity, updatedAt: new Date().toISOString() };
  await saveActivity(next);
  return next;
}

export async function finishActivity(activity: Activity, reason: string | null) {
  const next = { ...activity, status: "COMPLETED" as const, finishedAt: new Date().toISOString(), finishReason: reason, updatedAt: new Date().toISOString() };
  await saveActivity(next);
  await copyFile(activityPath(activity.id), recordActivityPath(activity.id, new Date(next.finishedAt!)));
  return next;
}

export function createTeam(name: string, order: number): Team {
  return { id: randomUUID(), name, memberIds: [], sortOrder: order };
}

export function createMatch(playerAIds: string[], playerBIds: string[], plannedGames: 1 | 2 | 3 | 4 | 5, order: number, round = 1, courtNumber = 1): Match {
  return { id: randomUUID(), playerAId: playerAIds[0], playerBId: playerBIds[0], playerAIds, playerBIds, plannedGames, status: "PENDING", order, round, courtNumber, games: [], scoreEvents: [], winnerTeamId: null, createdAt: new Date().toISOString(), startedAt: null, finishedAt: null };
}

function shuffle<T>(items: T[]) {
  const result = [...items];
  for (let index = result.length - 1; index > 0; index -= 1) {
    const randomIndex = randomInt(index + 1);
    [result[index], result[randomIndex]] = [result[randomIndex], result[index]];
  }
  return result;
}

export function generateRandomMatches(members: { id: string }[], count: number, plannedGames: 1 | 2 | 3 | 4 | 5, mode: "SINGLES" | "DOUBLES", courtCount = 1) {
  const slots = mode === "DOUBLES" ? 4 : 2;
  if (members.length < slots) return [];
  const players = members.map(member => ({ id: member.id, played: 0, last: -1 }));
  const targetAppearances = (count * slots) / players.length;
  type Player = typeof players[number];
  const matches: Match[] = [];
  let round = 1;
  function schedule(lineup: Player[], round: number, courtNumber: number) {
    for (const player of lineup) {
      player.played++;
      player.last = matches.length;
    }
    const ids = lineup.map(player => player.id);
    matches.push(createMatch(ids.slice(0, slots / 2), ids.slice(slots / 2), plannedGames, matches.length + 1, round, courtNumber));
  }

  while (matches.length < count) {
    const usedThisRound = new Set<string>();
    for (let courtNumber = 1; courtNumber <= courtCount && matches.length < count; courtNumber++) {
      const available = shuffle(players)
        .filter(player => !usedThisRound.has(player.id) && player.played < targetAppearances)
        .sort((a, b) => a.played - b.played || a.last - b.last);
      if (available.length < slots) break;
      const lineup = available.slice(0, slots);
      schedule(lineup, round, courtNumber);
      lineup.forEach(player => usedThisRound.add(player.id));
    }
    round++;
  }
  return matches;
}

function gameWinner(a: number, b: number) {
  if (a >= 30 || b >= 30) return a > b ? "A" : "B";
  if (a < 21 && b < 21) return null;
  if (Math.abs(a - b) >= 2) return a > b ? "A" : "B";
  return null;
}

export function rebuildMatch(match: Match) {
  const games: Game[] = [];
  let winsA = 0;
  let winsB = 0;
  for (const event of match.scoreEvents) {
    if (games.length >= match.plannedGames && games[games.length - 1]?.status === "COMPLETED") break;
    let game = games[games.length - 1];
    if (!game || game.status === "COMPLETED") {
      game = { number: games.length + 1, teamAScore: 0, teamBScore: 0, winnerTeamId: null, status: "IN_PROGRESS" };
      games.push(game);
    }
    if (event.sideId === match.playerAId) game.teamAScore += 1;
    if (event.sideId === match.playerBId) game.teamBScore += 1;
    const winner = gameWinner(game.teamAScore, game.teamBScore);
    if (winner) {
      game.winnerTeamId = winner === "A" ? match.playerAId : match.playerBId;
      game.status = "COMPLETED";
      if (winner === "A") winsA += 1;
      else winsB += 1;
    }
  }
  const finished = games.length === match.plannedGames && games[games.length - 1]?.status === "COMPLETED";
  const winnerTeamId = finished && winsA > winsB ? match.playerAId : finished && winsB > winsA ? match.playerBId : null;
  return { ...match, games, winnerTeamId, status: finished ? "COMPLETED" as const : match.status === "PENDING" ? "PENDING" as const : "IN_PROGRESS" as const, startedAt: match.scoreEvents.length ? match.startedAt ?? new Date().toISOString() : match.startedAt, finishedAt: finished ? match.finishedAt ?? new Date().toISOString() : null };
}

export function finalizeMatchWithScores(match: Match, rawScore: string) {
  const values = rawScore.split(/[,，;；]/).map((part) => part.trim()).filter(Boolean).map((part) => {
    const pair = part.split(/[-:：]/).map((value) => Number(value.trim()));
    return { a: pair[0], b: pair[1] };
  });
  if (values.length !== match.plannedGames || values.some((score) => !Number.isInteger(score.a) || !Number.isInteger(score.b) || score.a < 0 || score.b < 0)) return null;
  const games: Game[] = [];
  let winsA = 0;
  let winsB = 0;
  for (const [index, score] of values.entries()) {
    const winner = gameWinner(score.a, score.b);
    if (!winner) return null;
    const winnerTeamId = winner === "A" ? match.playerAId : match.playerBId;
    games.push({ number: index + 1, teamAScore: score.a, teamBScore: score.b, winnerTeamId, status: "COMPLETED" });
    if (winner === "A") winsA += 1;
    else winsB += 1;
  }
  return { ...match, games, scoreEvents: [], winnerTeamId: winsA > winsB ? match.playerAId : winsB > winsA ? match.playerBId : null, status: "COMPLETED" as const, startedAt: match.startedAt ?? new Date().toISOString(), finishedAt: new Date().toISOString() };
}

export function recordGameScore(match: Match, scoreA: number, scoreB: number) {
  const winner = gameWinner(scoreA, scoreB);
  if (!Number.isInteger(scoreA) || !Number.isInteger(scoreB) || scoreA < 0 || scoreB < 0 || !winner) return null;
  const gameNumber = match.games.length + 1;
  const winnerTeamId = winner === "A" ? match.playerAId : match.playerBId;
  const games = [...match.games, { number: gameNumber, teamAScore: scoreA, teamBScore: scoreB, winnerTeamId, status: "COMPLETED" as const }];
  const winsA = games.filter((game) => game.winnerTeamId === match.playerAId).length;
  const winsB = games.filter((game) => game.winnerTeamId === match.playerBId).length;
  const completed = gameNumber === match.plannedGames;
  return { ...match, games, scoreEvents: [], winnerTeamId: completed && winsA > winsB ? match.playerAId : completed && winsB > winsA ? match.playerBId : null, status: completed ? "COMPLETED" as const : "IN_PROGRESS" as const, startedAt: match.startedAt ?? new Date().toISOString(), finishedAt: completed ? new Date().toISOString() : null };
}

export async function getDeviceAccounts() {
  return readJsonFile<DeviceAccount[]>(deviceAccountsPath(), []);
}
