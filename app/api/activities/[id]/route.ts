import { NextResponse } from "next/server";
import { serviceForNextRally } from "@/lib/service";
import { getCurrentDevice } from "@/lib/auth/current-device";
import { finalizeMatchWithScores, finishActivity, generateRandomMatches, getActivity, rebuildMatch, recordGameScore, updateActivity, withActivityLock } from "@/lib/storage/activity-store";

type Context = { params: Promise<{ id: string }> };

export async function GET(_: Request, context: Context) {
  const device = await getCurrentDevice();
  const { id } = await context.params;
  const activity = await getActivity(id);
  if (!activity || !device || !activity.members.some((member) => member.deviceId === device.id)) return NextResponse.json({ error: "Activity not found" }, { status: 404 });
  return NextResponse.json({ activity });
}

export async function POST(request: Request, context: Context) {
  const { id } = await context.params;
  const body = await request.json();
  return withActivityLock(id, async () => {
    const device = await getCurrentDevice();
    const activity = await getActivity(id);
    if (!activity || !device || !activity.members.some((member) => member.deviceId === device.id)) return NextResponse.json({ error: "Activity not found" }, { status: 404 });
    const isOwner = activity.ownerId === device.id;
    const isReferee = (activity.refereeIds ?? []).includes(device.id);
    const canScore = isOwner || isReferee;

    if (body.action === "updateReferees" && isOwner) {
      const requested: string[] = Array.isArray(body.refereeIds) ? body.refereeIds.map((id: unknown) => String(id)) : [];
      const participantIds = new Set(activity.members.filter(member => member.role === "PARTICIPANT").map(member => member.id));
      if (requested.some(id => !participantIds.has(id))) return NextResponse.json({ error: "只能指定已加入的参与者为裁判" }, { status: 400 });
      activity.refereeIds = [...new Set(requested)];
      return NextResponse.json({ activity: await updateActivity(activity) });
    }

    if (body.action === "generateMatches" && isOwner) {
      const minimumMembers = activity.matchMode === "DOUBLES" ? 4 : 2;
      if (activity.members.length < minimumMembers) return NextResponse.json({ error: `At least ${minimumMembers} members are required` }, { status: 400 });
      if (body.appearancesPerPerson !== undefined || body.courtCount !== undefined) {
        const appearances = Number(body.appearancesPerPerson);
        const courtCount = Number(body.courtCount);
        if (!Number.isInteger(appearances) || appearances < 1 || appearances > 20 || !Number.isInteger(courtCount) || courtCount < 1 || courtCount > 20) return NextResponse.json({ error: "出场场数和球场数必须是有效的正整数" }, { status: 400 });
        activity.appearancesPerPerson = appearances;
        activity.courtCount = courtCount;
      }
      const slotsPerMatch = activity.matchMode === "DOUBLES" ? 4 : 2;
      if (!activity.appearancesPerPerson) {
        activity.matches = generateRandomMatches(activity.members, activity.totalMatchCount, activity.defaultGames, activity.matchMode, activity.courtCount ?? 1);
        activity.status = "ACTIVE";
        return NextResponse.json({ activity: await updateActivity(activity) });
      }
      const appearances = activity.appearancesPerPerson;
      const totalSlots = activity.members.length * appearances;
      if (totalSlots % slotsPerMatch !== 0) return NextResponse.json({ error: `成员人数 × 每人出场场数必须能被每场所需人数（${slotsPerMatch}）整除` }, { status: 400 });
      const totalMatchCount = totalSlots / slotsPerMatch;
      activity.totalMatchCount = totalMatchCount;
      activity.matches = generateRandomMatches(activity.members, totalMatchCount, activity.defaultGames, activity.matchMode, activity.courtCount ?? 1);
      activity.status = "ACTIVE";
      return NextResponse.json({ activity: await updateActivity(activity) });
    }
    if (body.action === "score" && canScore) {
      const match = activity.matches.find((item) => item.id === body.matchId);
      if (!match || match.status === "COMPLETED" || ![match.playerAId, match.playerBId].includes(body.sideId)) return NextResponse.json({ error: "Match cannot be scored" }, { status: 400 });
      if (!match.scoreEvents.length && match.games.length) return NextResponse.json({ error: "本场已使用整局比分录入" }, { status: 400 });
      const service = serviceForNextRally(match, body.serverId, body.openingReceiverId);
      if ((body.rallyCount !== undefined && body.rallyCount !== match.scoreEvents.length) || body.serverId !== service.serverId ||
          (service.opening && body.openingReceiverId !== undefined && body.openingReceiverId !== service.receiver)) {
        return NextResponse.json({ error: "比分或发球顺序已更新，请刷新计分板后重试" }, { status: 409 });
      }
      match.scoreEvents.push({
        sideId: body.sideId, serverId: service.serverId, gameNumber: service.gameNumber,
        ...(service.opening ? { openingReceiverId: service.receiver } : {}),
        operatorId: device.id, createdAt: new Date().toISOString(),
      });
      match.status = "IN_PROGRESS";
      Object.assign(match, rebuildMatch(match));
      return NextResponse.json({ activity: await updateActivity(activity) });
    }
    if (body.action === "undo" && canScore) {
      const match = activity.matches.find((item) => item.id === body.matchId);
      if (!match || !match.scoreEvents.length || match.status === "COMPLETED") return NextResponse.json({ error: "Nothing to undo" }, { status: 400 });
      match.scoreEvents.pop();
      Object.assign(match, rebuildMatch(match));
      return NextResponse.json({ activity: await updateActivity(activity) });
    }
    if (body.action === "setFinalScore" && canScore) {
      const match = activity.matches.find((item) => item.id === body.matchId);
      if (!match || match.status === "COMPLETED") return NextResponse.json({ error: "Match cannot be completed" }, { status: 400 });
      const finalized = finalizeMatchWithScores(match, String(body.finalScore ?? ""));
      if (!finalized) return NextResponse.json({ error: `Enter ${match.plannedGames} valid game scores, for example 21-18, 21-16` }, { status: 400 });
      Object.assign(match, finalized);
      return NextResponse.json({ activity: await updateActivity(activity) });
    }
    if (body.action === "recordGameScore" && canScore) {
      const match = activity.matches.find((item) => item.id === body.matchId);
      if (!match || match.status === "COMPLETED" || match.scoreEvents.length > 0) return NextResponse.json({ error: "This match is already being scored point by point" }, { status: 400 });
      const recorded = recordGameScore(match, Number(body.scoreA), Number(body.scoreB));
      if (!recorded) return NextResponse.json({ error: "Enter a valid badminton game score" }, { status: 400 });
      Object.assign(match, recorded);
      return NextResponse.json({ activity: await updateActivity(activity) });
    }
    if (body.action === "finishActivity" && isOwner) {
      const unfinished = activity.matches.some((match) => !["COMPLETED", "CANCELLED"].includes(match.status));
      if (unfinished && !body.force) return NextResponse.json({ error: "There are unfinished matches", unfinished: true }, { status: 409 });
      return NextResponse.json({ activity: await finishActivity(activity, body.reason ? String(body.reason) : null) });
    }
    return NextResponse.json({ error: "Operation not allowed" }, { status: 403 });
  });
}
