"use client";

import { useEffect, useSyncExternalStore } from "react";
import { FunctionsHttpError } from "@supabase/supabase-js";
import { ReceiptError, receiptProblem } from "./receipts";
import { getSupabase } from "./supabase";

/**
 * Profile pictures. They live in the private "avatars" bucket, and public.profiles says which one
 * is each user's current picture. Uploads go through the upload-avatar function (same JPG/PNG and
 * 5 MB rules as receipts, checked again on the server). Removing a picture only clears it from the
 * profile: the file stays in the bucket, as nobody deletes pictures from the website.
 */

type Avatar = { url: string | null; loading: boolean };
const NONE: Avatar = { url: null, loading: true };
const cache = new Map<string, Avatar>();
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

async function load(userId: string) {
  const sb = getSupabase();
  if (!sb) return;
  const { data } = await sb.from("profiles").select("avatar_path").eq("user_id", userId).maybeSingle();
  const path = data?.avatar_path as string | null | undefined;
  let url: string | null = null;
  if (path) {
    const signed = await sb.storage.from("avatars").createSignedUrl(path, 60 * 60);
    url = signed.data?.signedUrl ?? null;
  }
  cache.set(userId, { url, loading: false });
  emit();
}

/** The user's current profile picture link (signed, valid for an hour), or null when they have none. */
export function useAvatar(userId: string | null): Avatar {
  const value = useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => (userId ? (cache.get(userId) ?? NONE) : NONE),
    () => NONE,
  );
  useEffect(() => {
    if (userId && !cache.has(userId)) {
      cache.set(userId, NONE);
      void load(userId);
    }
  }, [userId]);
  return value;
}

/** Uploads a new profile picture for the signed-in user. Throws a ReceiptError with a plain message. */
export async function uploadAvatar(userId: string, file: File): Promise<void> {
  const sb = getSupabase();
  const failed = new ReceiptError("Upload didn't work", "The picture couldn't be uploaded right now. Please try again.");
  if (!sb) throw failed;
  const problem = await receiptProblem(file);
  if (problem) throw problem;
  const type = /\.png$/i.test(file.name) ? "image/png" : "image/jpeg";
  let status = 0;
  try {
    const { error } = await sb.functions.invoke("upload-avatar", { body: file, headers: { "Content-Type": type } });
    if (!error) {
      await load(userId);
      return;
    }
    if (error instanceof FunctionsHttpError) status = error.context.status;
  } catch {
    // Network trouble: the general message below.
  }
  const name = file.name || "That file";
  if (status === 413) throw new ReceiptError("File too large", `“${name}” is over the limit. The limit is 5 MB.`);
  if (status === 415) throw new ReceiptError("Wrong file type", `“${name}” isn't really a JPG or PNG. Only JPG and PNG pictures are allowed.`);
  if (status === 400) throw new ReceiptError("Empty file", `“${name}” has nothing in it. Please choose another picture.`);
  if (status === 401) throw new ReceiptError("Not signed in", "Please sign in again, then try once more.");
  throw failed;
}

/** Takes the picture off the profile. The file itself stays in the bucket. Returns an error message, or null. */
export async function removeAvatar(userId: string): Promise<string | null> {
  const sb = getSupabase();
  if (!sb) return "Not connected.";
  const { error } = await sb.from("profiles").update({ avatar_path: null, updated_at: new Date().toISOString() }).eq("user_id", userId);
  if (error) return "The picture wasn't removed. Please try again.";
  cache.set(userId, { url: null, loading: false });
  emit();
  return null;
}
