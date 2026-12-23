import { cookies } from "next/headers";
import { headers } from "next/headers";
import { DEVICE_COOKIE_NAME, hashDeviceToken } from "@/lib/auth/device-token";
import { getDeviceAccounts, withActivityLock } from "@/lib/storage/activity-store";
import { deviceAccountsPath, ensureDataDirectories, writeJsonAtomically } from "@/lib/storage/json-store";

type DeviceAccount = { id: string; nickname: string | null; tokenHash: string; createdAt: string; lastSeenAt: string };

export async function getCurrentDevice() {
  const requestHeaders = await headers();
  const requestedDeviceId = requestHeaders.get("x-device-id");
  const now = new Date().toISOString();
  const accounts = await getDeviceAccounts();
  if (requestedDeviceId) {
    const existing = accounts.find((account) => account.id === requestedDeviceId);
    if (existing) return existing;
    return withActivityLock("device-accounts", async () => {
      const latest = await getDeviceAccounts();
      const registered = latest.find((account) => account.id === requestedDeviceId);
      if (registered) return registered;
      const account: DeviceAccount = { id: requestedDeviceId, nickname: null, tokenHash: "", createdAt: now, lastSeenAt: now };
      await ensureDataDirectories();
      await writeJsonAtomically(deviceAccountsPath(), [...latest, account]);
      return account;
    });
  }
  const token = (await cookies()).get(DEVICE_COOKIE_NAME)?.value;
  if (!token) return null;
  const account = accounts.find((item) => item.tokenHash === hashDeviceToken(token));
  return account ?? null;
}
