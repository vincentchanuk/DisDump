// Extensions double as folder names. Windows reserves the first group; Chrome's
// File System Access API refuses to create files ending in the second.
const UNSAFE_EXTS = /^(?:con|prn|aux|nul|com\d|lpt\d|lnk|local|scf|url)$/;
const MAX_BASE_BYTES = 100;

function snowflakeDatePrefix(id) {
  const ms = Number((BigInt(id) >> 22n) + 1420070400000n);
  // UTC, like the zone-less timestamps in Discord's messages.json
  return new Date(ms).toISOString().slice(0, 19).replace("T", "_").replaceAll(":", "-");
}

export function buildAttachmentName(id, urlName, datePrefix) {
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

  return { ext, filename: `${datePrefix || snowflakeDatePrefix(id)}_${id}_${base}.${ext}` };
}
