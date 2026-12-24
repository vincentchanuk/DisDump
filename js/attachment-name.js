// Extensions double as folder names. Windows reserves the first group; Chrome's
// File System Access API refuses to create files ending in the second.
const UNSAFE_EXTS = /^(?:con|prn|aux|nul|com\d|lpt\d|cfg|dll|ini|lnk|manifest|scf|url)$/;
const MAX_BASE_BYTES = 100;

// UTC throughout: messages.json timestamps are UTC but often carry no zone.
function datePrefix(id, timestamp) {
  const zoned = /(?:Z|[+-]\d\d:?\d\d)$/i.test(timestamp) ? timestamp : `${timestamp}Z`;
  let date = new Date(zoned);
  if (isNaN(date)) date = new Date(Number((BigInt(id) >> 22n) + 1420070400000n));
  return date.toISOString().slice(0, 19).replace("T", "_").replaceAll(":", "-");
}

export function buildAttachmentName(id, urlName, timestamp) {
  let name = urlName;
  try { name = decodeURIComponent(urlName); } catch {}
  name = name.replace(/[<>:"/\\|?*\p{C}]/gu, "_");

  const dot = name.lastIndexOf(".");
  let ext = name.slice(dot + 1).toLowerCase();
  let base = name.slice(0, dot);
  if (dot < 0 || !/^[a-z0-9]{1,16}$/.test(ext) || UNSAFE_EXTS.test(ext)) {
    ext = "bin";
    base = name;
  }

  // Limit bytes, not characters; stream mode drops a character cut in half.
  const bytes = new TextEncoder().encode(base).slice(0, MAX_BASE_BYTES);
  base = new TextDecoder().decode(bytes, { stream: true });

  return { ext, filename: `${datePrefix(id, timestamp)}_${id}_${base}.${ext}` };
}
