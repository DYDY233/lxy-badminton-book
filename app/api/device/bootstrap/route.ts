import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { DEVICE_COOKIE_NAME, createDeviceToken, hashDeviceToken } from "@/lib/auth/device-token";
import { deviceAccountsPath, ensureDataDirectories, readJsonFile, writeJsonAtomically } from "@/lib/storage/json-store";

type DeviceAccount = {
  id: string;
  nickname: string | null;
  tokenHash: string;
  createdAt: string;
  lastSeenAt: string;
};

export async function POST() {
  await ensureDataDirectories();
  const cookieStore = await cookies();
  const token = cookieStore.get(DEVICE_COOKIE_NAME)?.value;
  const accountsPath = deviceAccountsPath();
  const accounts = await readJsonFile<DeviceAccount[]>(accountsPath, []);
  const now = new Date().toISOString();
  const existing = token
    ? accounts.find((account) => account.tokenHash === hashDeviceToken(token))
    : undefined;

  if (existing) {
    existing.lastSeenAt = now;
    await writeJsonAtomically(accountsPath, accounts);
    return NextResponse.json({ id: existing.id, nickname: existing.nickname });
  }

  const { token: newToken, tokenHash } = createDeviceToken();
  const account: DeviceAccount = {
    id: crypto.randomUUID(),
    nickname: null,
    tokenHash,
    createdAt: now,
    lastSeenAt: now,
  };
  await writeJsonAtomically(accountsPath, [...accounts, account]);

  const response = NextResponse.json({ id: account.id, nickname: account.nickname });
  response.cookies.set(DEVICE_COOKIE_NAME, newToken, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    maxAge: 60 * 60 * 24 * 180,
    path: "/",
  });
  return response;
}
