"use client";

// Push on this browser, for the settings card, the bell's offer and the
// desk's own upkeep. Signing out drops the browser's subscription (a
// signed-out device gets nothing), so the browser remembers that this person
// had notifications on (`mark`), and the desk turns them on again, without
// asking, the next time they open it here (restorePush). Turning them off
// here, or removing this device from another one, forgets the mark.

import type { HdPushDevice } from "@/lib/helpdesk/push-shared";
import { getJson, listOf, sendJson } from "../api";
import { deskRegistration, detectBrave, fingerprintOf, readPlatform, urlBase64ToUint8Array, SW_SCOPE } from "./platform";

const key = (userId: number) => `compass:desk-push:${userId}`;

export function markPush(userId: number, on: boolean): void {
  try {
    if (on) localStorage.setItem(key(userId), "1");
    else localStorage.removeItem(key(userId));
  } catch {
    /* no storage: notifications are turned on by hand after a sign-in */
  }
}

function marked(userId: number): boolean {
  try {
    return localStorage.getItem(key(userId)) === "1";
  } catch {
    return false;
  }
}

/** The browser would not subscribe (its push service is off or unreachable). */
export class PushRefusedByBrowser extends Error {}

function sameBytes(a: Uint8Array, b: Uint8Array): boolean {
  return a.length === b.length && a.every((v, i) => v === b[i]);
}

/** Subscribe this browser and register it. The permission must be granted already. `restore`: the desk's upkeep, not a click. */
export async function subscribeHere(userId: number, restore = false): Promise<HdPushDevice> {
  const brave = await detectBrave();
  const { touchMac } = readPlatform(brave);
  const reg = await deskRegistration();
  const { public_key } = await getJson<{ public_key: string }>("/api/helpdesk/push/vapid", "Couldn't prepare notifications.");
  const wanted = urlBase64ToUint8Array(public_key);
  let sub = await reg.pushManager.getSubscription();
  // A subscription made with another key (keys reset) can't be used: replace it.
  const old = sub?.options.applicationServerKey;
  if (sub && old && !sameBytes(new Uint8Array(old), wanted)) {
    await sub.unsubscribe().catch(() => {});
    sub = null;
  }
  if (!sub) {
    try {
      sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: wanted });
    } catch (e) {
      throw new PushRefusedByBrowser((e as Error).message || "no reason given");
    }
  }
  const { device } = await sendJson<{ device: HdPushDevice }>(
    "/api/helpdesk/push/subscriptions",
    "POST",
    { subscription: sub.toJSON(), brave, touch_mac: touchMac, ...(restore ? { restore: true } : {}) },
    "Couldn't turn on notifications."
  );
  markPush(userId, true);
  return device;
}

/** Whether this browser gets the person's desk notifications now: its device, else null. */
export async function deviceHere(): Promise<HdPushDevice | null> {
  const reg = await navigator.serviceWorker.getRegistration(SW_SCOPE);
  const sub = await reg?.pushManager.getSubscription();
  if (!sub) return null;
  const mine = await fingerprintOf(sub.endpoint);
  return listOf<HdPushDevice>(await getJson("/api/helpdesk/push/devices", "Couldn't load your devices."), "devices").find((d) => d.fingerprint === mine) ?? null;
}

export type PushHere = "on" | "off" | "blocked" | "unavailable";

/**
 * The desk opened: turn notifications back on when this person had them on in this browser and a sign-out (or an
 * expired session) dropped them. Quiet, and never asks for a permission. Answers how things stand.
 */
export async function restorePush(userId: number): Promise<PushHere> {
  const p = readPlatform(false);
  if (!p.secure || !p.pushSupported || p.iosNeedsInstall) return "unavailable";
  if (Notification.permission === "denied") return "blocked";
  if (Notification.permission !== "granted") return "off";
  if (await deviceHere()) {
    markPush(userId, true);
    return "on";
  }
  if (!marked(userId)) return "off";
  try {
    await subscribeHere(userId, true);
    return "on";
  } catch (e) {
    // 409: the person removed this device from another one, and it stays off until it is turned on here.
    if ((e as { status?: number }).status === 409) markPush(userId, false);
    return "off";
  }
}
