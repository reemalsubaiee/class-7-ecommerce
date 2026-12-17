// Supabase Edge Function: upload-avatar
// The only way to set a profile picture: users can't upload to the private "avatars" bucket directly.
// Same rules as upload-receipt (it's a copy with a different bucket), and it also records the new
// picture in public.profiles. Older pictures stay in the bucket; nobody deletes pictures from the website.
// It enforces the image rules on the server, whatever the browser claims:
//   - signed in
//   - at most 5 MB, and not empty
//   - really a JPG or PNG: checked from the file's own bytes, not its name or the type the browser sends
// The file goes to avatars/<user id>/<random id>.jpg|png, is saved as the user's picture, and the path is returned.
// Replies never include internal error details; the website writes its own messages from the status code:
//   413 too large · 415 wrong type · 400 empty · 401 not signed in · 500 anything else
import "jsr:@supabase/functions-js/edge-runtime.d.ts";
import { createClient } from "npm:@supabase/supabase-js@2";

const MAX_BYTES = 5 * 1024 * 1024;

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { ...CORS, "Content-Type": "application/json" } });

/** Identifies a JPG or PNG from its bytes, including a proper ending, so a truncated or fake file is refused. */
function kindOf(b: Uint8Array): { ext: "jpg" | "png"; type: string } | null {
  const n = b.length;
  // JPG: starts FF D8 FF and ends with the end-of-image marker FF D9 (allowing trailing padding).
  if (n > 4 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) {
    for (let i = n - 1; i >= Math.max(1, n - 64); i--) if (b[i - 1] === 0xff && b[i] === 0xd9) return { ext: "jpg", type: "image/jpeg" };
    return null;
  }
  // PNG: 8-byte signature, the IHDR chunk first, and the IEND chunk at the end.
  const sig = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
  if (n > 33 && sig.every((v, i) => b[i] === v)) {
    const ihdr = String.fromCharCode(b[12], b[13], b[14], b[15]) === "IHDR";
    const iend = String.fromCharCode(b[n - 8], b[n - 7], b[n - 6], b[n - 5]) === "IEND";
    return ihdr && iend ? { ext: "png", type: "image/png" } : null;
  }
  return null;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: CORS });
  if (req.method !== "POST") return json({ error: "Use POST." }, 405);

  // Who is uploading: checked with their own sign-in token.
  const userClient = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!, {
    global: { headers: { Authorization: req.headers.get("Authorization") ?? "" } },
    auth: { persistSession: false },
  });
  const { data: who } = await userClient.auth.getUser();
  if (!who.user) return json({ error: "Please sign in first." }, 401);

  // Keep at most 5 MB, whatever Content-Length says. Past that, the rest is read and thrown away
  // (answering before the upload finishes leaves the browser waiting), up to 20 MB, then cut off.
  const TOO_BIG = "File too large: the limit is 5 MB.";
  const chunks: Uint8Array[] = [];
  let size = 0;
  const reader = req.body?.getReader();
  if (reader) {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.length;
      if (size > 4 * MAX_BYTES) {
        await reader.cancel();
        return json({ error: TOO_BIG }, 413);
      }
      if (size <= MAX_BYTES) chunks.push(value);
    }
  }
  if (size > MAX_BYTES) return json({ error: TOO_BIG }, 413);
  if (size === 0) return json({ error: "Empty file." }, 400);
  const bytes = new Uint8Array(size);
  let at = 0;
  for (const c of chunks) {
    bytes.set(c, at);
    at += c.length;
  }

  const kind = kindOf(bytes);
  if (!kind) return json({ error: "Wrong file type: only JPG and PNG are allowed." }, 415);

  // Only this function may write to the bucket, so it uses the server key (never sent to browsers).
  const admin = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!, {
    auth: { persistSession: false },
  });
  const path = `${who.user.id}/${crypto.randomUUID()}.${kind.ext}`;
  const { error } = await admin.storage.from("avatars").upload(path, bytes, { contentType: kind.type, upsert: false });
  if (error) {
    // The details go to the function logs only, never to the user.
    console.error("avatar upload failed:", error.message);
    return json({ error: "Upload didn't work." }, 500);
  }
  const saved = await admin
    .from("profiles")
    .upsert({ user_id: who.user.id, avatar_path: path, updated_at: new Date().toISOString() });
  if (saved.error) {
    console.error("avatar save failed:", saved.error.message);
    return json({ error: "Upload didn't work." }, 500);
  }
  return json({ path });
});
