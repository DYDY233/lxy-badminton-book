import { NextResponse } from "next/server";
import { getCurrentDevice } from "@/lib/auth/current-device";
import { joinActivity, listAllActivities } from "@/lib/storage/activity-store";

export async function POST(request: Request) {
  const device = await getCurrentDevice();
  if (!device) return NextResponse.json({ error: "请先初始化设备账号" }, { status: 401 });
  const body = await request.json();
  const activity = (await listAllActivities()).find((item) => item.inviteCode === String(body.inviteCode));
  if (!activity) return NextResponse.json({ error: "邀请码无效" }, { status: 404 });
  return NextResponse.json({ activity: await joinActivity(activity, device.id, String(body.nickname ?? device.nickname ?? "参与者")) });
}
