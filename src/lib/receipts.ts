"use client";

import { FunctionsHttpError } from "@supabase/supabase-js";
import { getSupabase } from "./supabase";

/** What the receipt reader suggests. Every field may be missing; the user checks before saving. */
export type ReceiptReading = { fils?: number; merchant?: string; category?: string; date?: string | null };

const MAX_SIDE = 1600; // pixels: plenty for reading text, and keeps uploads small

/** Shrinks any photo the browser can open into a JPEG under the bucket's 5 MB limit. */
async function toJpeg(file: File): Promise<Blob> {
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    throw new Error("Couldn't open that photo. Use a JPG, PNG or WebP picture of the receipt.");
  }
  const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext("2d")!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  const blob = await new Promise<Blob | null>((ok) => canvas.toBlob(ok, "image/jpeg", 0.85));
  if (!blob) throw new Error("Couldn't prepare that photo.");
  if (blob.size > 5 * 1024 * 1024) throw new Error("That photo is too large, even after shrinking it.");
  return blob;
}

/** Uploads a receipt photo to the user's own folder in the private bucket. Returns its path. */
export async function uploadReceipt(file: File): Promise<string> {
  const sb = getSupabase();
  if (!sb) throw new Error("Receipts need Supabase.");
  const { data } = await sb.auth.getUser();
  if (!data.user) throw new Error("Sign in first.");
  const path = `${data.user.id}/${crypto.randomUUID()}.jpg`;
  const { error } = await sb.storage.from("receipts").upload(path, await toJpeg(file), { contentType: "image/jpeg" });
  if (error) throw new Error(`Upload failed: ${error.message}`);
  return path;
}

/** Asks the read-receipt function for the amount, shop, category and date. */
export async function readReceipt(path: string): Promise<{ reading: ReceiptReading; error?: string }> {
  const sb = getSupabase();
  if (!sb) return { reading: {}, error: "Receipts need Supabase." };
  const { data, error } = await sb.functions.invoke("read-receipt", { body: { path } });
  if (!error) return { reading: data as ReceiptReading };
  // The function explains what went wrong in its JSON body, sometimes with partial results.
  if (error instanceof FunctionsHttpError) {
    const body = await error.context.json().catch(() => null);
    if (body && typeof body.error === "string") return { reading: body as ReceiptReading, error: body.error };
  }
  return { reading: {}, error: "Couldn't read the receipt right now. Fill it in by hand." };
}

/** A link to view a receipt that works for 5 minutes (the bucket is private). */
export async function receiptUrl(path: string): Promise<string | null> {
  const { data } = (await getSupabase()?.storage.from("receipts").createSignedUrl(path, 300)) ?? { data: null };
  return data?.signedUrl ?? null;
}

/** Removes a receipt photo that was attached but never saved with an expense. */
export async function deleteReceipt(path: string) {
  await getSupabase()?.storage.from("receipts").remove([path]);
}
