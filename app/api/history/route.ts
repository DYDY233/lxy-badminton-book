import { NextResponse } from "next/server";
import { getCurrentDevice } from "@/lib/auth/current-device";
import { listRecordsForDevice } from "@/lib/storage/activity-store";

export async function GET() {
  const device = await getCurrentDevice();
  if (!device) return NextResponse.json({ records: [] });
  const records = await listRecordsForDevice(device.id);
  return NextResponse.json({ records: records.sort((a, b) => (b.finishedAt ?? "").localeCompare(a.finishedAt ?? "")) });
}
