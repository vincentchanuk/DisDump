import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";

// vercel.json only applies in production, so inline code that works on a local
// server would be blocked once deployed.
const root = new URL("../", import.meta.url);
const files = ["index.html", "app.js", ...readdirSync(new URL("js/", root)).map(name => `js/${name}`)];

for (const file of files) {
  test(`${file} has no inline code or styles that the CSP blocks`, () => {
    const source = readFileSync(new URL(file, root), "utf8");
    for (const [tag] of source.matchAll(/<[a-z][^>]*>/gi)) {
      assert.doesNotMatch(tag, /\s(on[a-z]+|style)\s*=/i);
      if (/^<script/i.test(tag)) assert.match(tag, /\ssrc="(?!https?:|\/\/)|type="application\/ld\+json"/);
      assert.doesNotMatch(tag, /^<style/i);
    }
  });
}
