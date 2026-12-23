import { createHash, randomBytes } from "node:crypto";

export const DEVICE_COOKIE_NAME = "badminton_device";
export const DEVICE_STORAGE_KEY = "badminton_device_id";

export function createDeviceToken() {
  const token = randomBytes(32).toString("base64url");
  return { token, tokenHash: hashDeviceToken(token) };
}

export function hashDeviceToken(token: string) {
  return createHash("sha256").update(token).digest("hex");
}
