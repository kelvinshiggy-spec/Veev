import "server-only";
import { createHash } from "node:crypto";
import { BlobError, BlobPreconditionFailedError, del, get, head, list, put, BlobNotFoundError } from "@vercel/blob";

// Private Vercel Blob storage for encrypted sync data. Files are named after a hash of the login
// value, so even someone who can list the storage can't use what they see to sign in.

export const syncConfigured = () => !!(process.env.BLOB_READ_WRITE_TOKEN || process.env.BLOB_STORE_ID);

const folder = (token: string) => `sync/v1/${createHash("sha256").update(token).digest("hex")}`;
const tag = (etag: string) => etag.replace(/^W\//, "");

export async function read(token: string, file: string, known?: string) {
  const r = await get(`${folder(token)}/${file}`, { access: "private", useCache: false, ifNoneMatch: known });
  if (!r) return null;
  const version = tag(r.blob.etag);
  if (r.statusCode === 304 || version === known) {
    await r.stream?.cancel();
    return { version, stream: null };
  }
  return { version, stream: r.stream };
}

/** Writes only if the stored copy is still `known` (or doesn't exist yet when creating). Null on conflict. */
export async function writeVault(token: string, body: Buffer, known: string | null): Promise<string | null> {
  const path = `${folder(token)}/vault`;
  try {
    const r = await put(path, body, {
      access: "private",
      contentType: "application/octet-stream",
      cacheControlMaxAge: 60,
      ...(known ? { allowOverwrite: true, ifMatch: known } : { allowOverwrite: false }),
    });
    return tag(r.etag);
  } catch (e) {
    if (e instanceof BlobPreconditionFailedError) return null;
    // These two have no error class of their own: already created, or deleted since it was read.
    if (e instanceof BlobError && (known ? /does not exist/i : /already exists/i).test(e.message)) return null;
    throw e;
  }
}

export async function writeMedia(token: string, file: string, body: Buffer) {
  await put(`${folder(token)}/${file}`, body, { access: "private", contentType: "application/octet-stream", allowOverwrite: true });
}

// Media can only be added next to an existing vault, so strangers can't fill the storage.
const seen = new Set<string>();
export async function vaultExists(token: string): Promise<boolean> {
  const path = `${folder(token)}/vault`;
  if (seen.has(path)) return true;
  try {
    await head(path);
    seen.add(path);
    return true;
  } catch (e) {
    if (e instanceof BlobNotFoundError) return false;
    throw e;
  }
}

export async function removeFiles(token: string, files: string[]) {
  await del(files.map((f) => `${folder(token)}/${f}`));
}

export async function removeAll(token: string) {
  const prefix = `${folder(token)}/`;
  seen.delete(`${prefix}vault`);
  let cursor: string | undefined;
  do {
    const page = await list({ prefix, cursor, limit: 1000 });
    if (page.blobs.length) await del(page.blobs.map((b) => b.pathname));
    cursor = page.hasMore ? page.cursor : undefined;
  } while (cursor);
}
