import { test } from "node:test";
import assert from "node:assert/strict";
import { downloadAttachments, findSavedAttachments } from "../js/downloader.js";

// Mimics the File System Access API: data only lands in the file on close().
function fakeFolder({ failWrite } = {}) {
  const files = new Map();
  return {
    files,
    async getFileHandle(name) {
      if (!files.has(name)) files.set(name, "");
      return {
        async getFile() { return { size: files.get(name).length }; },
        async createWritable() {
          let data = "";
          return {
            async write(chunk) {
              if (failWrite) throw new DOMException("write failed", failWrite);
              data += new TextDecoder().decode(chunk);
            },
            async close() { files.set(name, data); },
            async abort() {}
          };
        }
      };
    },
    async removeEntry(name) { files.delete(name); }
  };
}

const makeItems = (count) => Array.from({ length: count }, (_, i) => ({
  url: `https://cdn.example/${i}`, filename: `file-${i}.png`, ext: "png"
}));

async function run(items, respond, folder = fakeFolder()) {
  const savedItems = [];
  globalThis.fetch = async (url) => respond(url);
  const result = await downloadAttachments(items, {
    controller: new AbortController(),
    getFolder: async () => folder,
    onSaved: (item) => savedItems.push(item),
    onProgress() {},
    onRateLimit() {},
    retryBaseMs: 5
  });
  return { result, savedItems, folder };
}

test("failed writes are not counted as saved and leave no files", async () => {
  const folder = fakeFolder({ failWrite: "NotAllowedError" });
  const { result, savedItems } = await run(makeItems(20), () => new Response("data"), folder);
  assert.deepEqual([result.saved, result.failed], [0, 20]);
  assert.equal(savedItems.length, 0);
  assert.equal(folder.files.size, 0);
});

test("a failed write keeps a file saved earlier under the same name", async () => {
  const folder = fakeFolder({ failWrite: "NotAllowedError" });
  folder.files.set("file-0.png", "earlier");
  await run(makeItems(1), () => new Response("data"), folder);
  assert.equal(folder.files.get("file-0.png"), "earlier");
});

test("full storage stops the run early", async () => {
  const folder = fakeFolder({ failWrite: "QuotaExceededError" });
  const { result } = await run(makeItems(200), () => new Response("data"), folder);
  assert.equal(result.storageFull, true);
  assert.ok(result.failed <= 16);
});

test("404 and 403 are unavailable; exhausted retries are failed", async () => {
  const calls = {};
  const { result } = await run(makeItems(3), (url) => {
    calls[url] = (calls[url] || 0) + 1;
    return new Response("", { status: { 0: 404, 1: 403, 2: 429 }[url.at(-1)] });
  });
  assert.deepEqual([result.saved, result.unavailable, result.failed], [0, 2, 1]);
  assert.deepEqual(Object.values(calls).sort(), [1, 1, 5]);
});

test("one 429 pauses every worker for Retry-After", async () => {
  let limitedAt = 0;
  const tooEarly = [];
  const { result } = await run(makeItems(60), async (url) => {
    if (!limitedAt && url.endsWith("/0")) {
      limitedAt = Date.now();
      return new Response("", { status: 429, headers: { "Retry-After": "1" } });
    }
    const startedAt = Date.now();
    if (limitedAt && startedAt - limitedAt > 50 && startedAt - limitedAt < 950) tooEarly.push(url);
    await new Promise((resolve) => setTimeout(resolve, 60));
    return new Response("data");
  });
  assert.equal(result.saved, 60);
  assert.deepEqual(tooEarly, []);
});

test("only non-empty files with the expected name count as already saved", async () => {
  const sizes = { "file-0.png": 4, "file-1.png": 0, "file-2.png.crswap": 4, "unrelated.png": 4 };
  const handles = Object.entries(sizes).map(([name, size]) => ({ kind: "file", name, getFile: async () => ({ size }) }));
  const rootHandle = {
    async getDirectoryHandle(name) {
      if (name !== "png") throw new DOMException("missing", "NotFoundError");
      return { async *values() { yield* handles; } };
    }
  };
  const items = [...makeItems(3), { filename: "clip.mp4", ext: "mp4" }];
  const saved = await findSavedAttachments(items, { rootHandle, signal: new AbortController().signal, onProgress() {} });
  assert.deepEqual(saved, [items[0]]);
  assert.equal(items[0].fileHandle, handles[0]);
});
