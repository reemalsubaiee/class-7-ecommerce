"use client";

import { useEffect, useSyncExternalStore } from "react";
import { FunctionsHttpError } from "@supabase/supabase-js";
import { getSupabase } from "./supabase";

/** What the receipt reader suggests. Every field may be missing; the user checks before saving. */
export type ReceiptReading = { fils?: number; merchant?: string; category?: string; date?: string | null };

/** Receipts must be JPG or PNG pictures of at most 5 MB. The bucket enforces the same rules. */
export const RECEIPT_MAX_BYTES = 5 * 1024 * 1024;
export const RECEIPT_ACCEPT = ".jpg,.jpeg,.png,image/jpeg,image/png";

type Kind = { ext: "jpg" | "png"; type: "image/jpeg" | "image/png" };

/** Reads the first bytes, so a file renamed to .jpg that isn't really a picture is still refused. */
async function sniff(file: File): Promise<Kind | null> {
  const b = new Uint8Array(await file.slice(0, 8).arrayBuffer());
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return { ext: "jpg", type: "image/jpeg" };
  if (b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47) return { ext: "png", type: "image/png" };
  return null;
}

/** Rounded up, so a file just over the limit never reads as "5.0 MB". */
const size = (bytes: number) => `${(Math.ceil((bytes / (1024 * 1024)) * 10) / 10).toFixed(1)} MB`;

/** Returns a polite reason to refuse the file, or null when it's a JPG/PNG of 5 MB or less. */
export async function receiptProblem(file: File): Promise<string | null> {
  const name = file.name || "That file";
  const extOk = /\.(jpe?g|png)$/i.test(file.name);
  if (!extOk || (file.type && !["image/jpeg", "image/png"].includes(file.type))) {
    return `Sorry, “${name}” isn't a JPG or PNG picture. Please choose a photo of the receipt in JPG or PNG format.`;
  }
  if (file.size === 0) return `Sorry, “${name}” is empty. Please choose another photo.`;
  if (file.size > RECEIPT_MAX_BYTES) {
    return `Sorry, “${name}” is ${size(file.size)}. Receipts can be up to 5 MB, so please choose a smaller photo.`;
  }
  if (!(await sniff(file))) {
    return `Sorry, “${name}” doesn't look like a real JPG or PNG picture. Please choose another photo.`;
  }
  return null;
}

/** Uploads the picked file as it is to the user's own folder in the private bucket. Returns its path. */
export async function uploadReceipt(file: File): Promise<string> {
  const sb = getSupabase();
  if (!sb) throw new Error("Receipts need Supabase.");
  const problem = await receiptProblem(file);
  if (problem) throw new Error(problem);
  const kind = (await sniff(file))!;
  const { data } = await sb.auth.getUser();
  if (!data.user) throw new Error("Please sign in first.");
  const path = `${data.user.id}/${crypto.randomUUID()}.${kind.ext}`;
  const { error } = await sb.storage.from("receipts").upload(path, file, { contentType: kind.type });
  if (error) throw new Error(`Sorry, the upload didn't work (${error.message}). Please try again.`);
  return path;
}

/** Asks the read-receipt function for the amount, shop, category and date. */
export async function readReceipt(path: string): Promise<{ reading: ReceiptReading; error?: string }> {
  const sb = getSupabase();
  if (!sb) return { reading: {}, error: "Receipts need Supabase." };
  try {
    const { data, error } = await sb.functions.invoke("read-receipt", { body: { path } });
    if (!error) return { reading: data as ReceiptReading };
    // The function explains what went wrong in its JSON body.
    if (error instanceof FunctionsHttpError) {
      const body = await error.context.json().catch(() => null);
      if (body && typeof body.error === "string") return { reading: {}, error: body.error };
    }
  } catch {
    // Network trouble: fall through to the general message.
  }
  return { reading: {}, error: "The receipt reader isn't answering right now." };
}

/** Removes a receipt photo that was attached but never saved with an expense. */
export async function deleteReceipt(path: string) {
  urls.delete(path);
  listeners.forEach((l) => l());
  await getSupabase()?.storage.from("receipts").remove([path]);
}

// ---------- showing private pictures ----------
// The bucket is private, so each picture is shown through a signed link that expires.
// Links are made in batches and reused until shortly before they expire.

const LIFETIME = 60 * 60; // seconds
type Entry = { url: string | null; expires: number };
const urls = new Map<string, Entry>();
const listeners = new Set<() => void>();
let queued = new Set<string>();
let timer: number | undefined;

function fresh(path: string) {
  const e = urls.get(path);
  return !!e && e.expires > Date.now() + 60_000;
}

/** Asks for signed links for any of these paths that don't have a fresh one. */
function request(path: string) {
  if (fresh(path)) return;
  queued.add(path);
  if (timer !== undefined) return;
  timer = window.setTimeout(async () => {
    const batch = [...queued];
    queued = new Set();
    timer = undefined;
    const sb = getSupabase();
    if (!sb) return;
    const { data } = await sb.storage.from("receipts").createSignedUrls(batch, LIFETIME);
    const expires = Date.now() + LIFETIME * 1000;
    for (const p of batch) {
      const hit = data?.find((d) => d.path === p);
      // A failed link is retried after 2 minutes.
      urls.set(p, { url: hit?.signedUrl ?? null, expires: hit?.signedUrl ? expires : Date.now() + 120_000 });
    }
    listeners.forEach((l) => l());
  }, 0);
}

function subscribe(l: () => void) {
  listeners.add(l);
  return () => listeners.delete(l);
}

/** A viewable link for a receipt: undefined while loading, null if it can't be shown. */
export function useReceiptUrl(path: string | null | undefined): string | null | undefined {
  useEffect(() => {
    if (path) request(path);
  }, [path]);
  return useSyncExternalStore(
    subscribe,
    () => (path ? urls.get(path)?.url : null),
    () => undefined,
  );
}
