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

/**
 * Why a receipt was refused, in the user's words. `label` names the rule that was broken.
 * The website writes every message itself: nothing from the server or Supabase is shown to users.
 */
export class ReceiptError extends Error {
  constructor(
    public label: "Wrong file type" | "File too large" | "Empty file" | "Not signed in" | "Upload didn't work",
    message: string,
  ) {
    super(message);
  }
}

const ONLY = "Only JPG and PNG photos are allowed.";

/** Describes a file by its extension, e.g. "a WebP file", for the wrong-type message. */
function describe(name: string) {
  const ext = name.match(/\.([A-Za-z0-9]{1,5})$/)?.[1];
  if (!ext) return "not a JPG or PNG";
  const nice = ext.toLowerCase() === "webp" ? "WebP" : ext.toUpperCase();
  return `a${/^[AEFHILMNORSX]/.test(nice) ? "n" : ""} ${nice} file`;
}

const wrongType = (name: string) => new ReceiptError("Wrong file type", `“${name}” is ${describe(name)}. ${ONLY}`);
const fakeType = (name: string) =>
  new ReceiptError("Wrong file type", `“${name}” is named like a picture but isn't really a JPG or PNG. ${ONLY}`);
const tooLarge = (name: string, bytes?: number) =>
  new ReceiptError("File too large", `“${name}”${bytes ? ` is ${size(bytes)}` : " is over the limit"}. The limit is 5 MB, so please choose a smaller photo.`);
const empty = (name: string) => new ReceiptError("Empty file", `“${name}” has nothing in it. Please choose another photo.`);
const failed = () => new ReceiptError("Upload didn't work", "The photo couldn't be uploaded right now. Please try again.");

/** Returns why the file breaks the rules (type first, then size), or null when it's a JPG/PNG of 5 MB or less. */
export async function receiptProblem(file: File): Promise<ReceiptError | null> {
  const name = file.name || "That file";
  const extOk = /\.(jpe?g|png)$/i.test(file.name);
  if (!extOk || (file.type && !["image/jpeg", "image/png"].includes(file.type))) return wrongType(name);
  if (file.size === 0) return empty(name);
  if (file.size > RECEIPT_MAX_BYTES) return tooLarge(name, file.size);
  if (!(await sniff(file))) return fakeType(name);
  return null;
}

/**
 * Uploads the picked file as it is. It goes through the upload-receipt function, which checks the
 * same rules again on the server (users can't write to the bucket directly). Returns its path.
 * Throws a ReceiptError; the server's reply is only used for its status code, never its text.
 */
export async function uploadReceipt(file: File): Promise<string> {
  const sb = getSupabase();
  if (!sb) throw failed();
  const problem = await receiptProblem(file);
  if (problem) throw problem;
  const kind = (await sniff(file))!;
  const name = file.name || "That file";
  let status = 0;
  try {
    const { data, error } = await sb.functions.invoke("upload-receipt", { body: file, headers: { "Content-Type": kind.type } });
    if (!error && typeof data?.path === "string") return data.path;
    if (error instanceof FunctionsHttpError) status = error.context.status;
  } catch {
    // Network trouble: the general message below.
  }
  if (status === 413) throw tooLarge(name);
  if (status === 415) throw fakeType(name);
  if (status === 400) throw empty(name);
  if (status === 401) throw new ReceiptError("Not signed in", "Please sign in again, then try once more.");
  throw failed();
}

/**
 * Asks the read-receipt function for the amount, shop, category and date.
 * `ok: false` means it couldn't read it; the reason stays in the server logs, not on screen.
 */
export async function readReceipt(path: string): Promise<{ reading: ReceiptReading; ok: boolean }> {
  const sb = getSupabase();
  if (!sb) return { reading: {}, ok: false };
  try {
    const { data, error } = await sb.functions.invoke("read-receipt", { body: { path } });
    if (!error) return { reading: data as ReceiptReading, ok: true };
  } catch {
    // Network trouble.
  }
  return { reading: {}, ok: false };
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
