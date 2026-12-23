import { NextResponse } from "next/server";
import { getCurrentDevice } from "@/lib/auth/current-device";
import { createActivity, listActivitiesForDevice } from "@/lib/storage/activity-store";

export async function GET() {
  const device = await getCurrentDevice();
  if (!device) return NextResponse.json({ activities: [] });
  return NextResponse.json({ activities: await listActivitiesForDevice(device.id) });
}

export async function POST(request: Request) {
  const device = await getCurrentDevice();
  if (!device) return NextResponse.json({ error: "请先初始化设备账号" }, { status: 401 });
  const body = await request.json();
  if (!body.name || !body.eventDate || ![1, 2, 3, 4, 5].includes(body.defaultGames) || !Number.isInteger(body.appearancesPerPerson) || body.appearancesPerPerson < 1 || body.appearancesPerPerson > 20 || !Number.isInteger(body.courtCount) || body.courtCount < 1 || body.courtCount > 20 || !["SINGLES", "DOUBLES"].includes(body.matchMode)) return NextResponse.json({ error: "活动参数不完整" }, { status: 400 });
  const totalMatchCount = 0;
  const activity = await createActivity({ name: String(body.name).trim(), eventDate: String(body.eventDate), defaultGames: body.defaultGames, totalMatchCount, appearancesPerPerson: body.appearancesPerPerson, courtCount: body.courtCount, matchMode: body.matchMode, ownerId: device.id, nickname: String(body.nickname ?? device.nickname ?? "组织者").trim() || "组织者" });
  return NextResponse.json({ activity }, { status: 201 });
}
