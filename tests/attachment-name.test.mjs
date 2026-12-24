import test from "node:test";
import assert from "node:assert/strict";
import { buildAttachmentName } from "../js/attachment-name.js";

const ID = "175928847299117063"; // 2016-04-30 11:18:25 UTC
const DATE = "2024-05-06_07-08-09";
const SENT = "2024-05-06 07:08:09";

test("date comes from the message, or from the ID when there is none", () => {
  assert.equal(buildAttachmentName(ID, "image.png", SENT).filename, `${DATE}_${ID}_image.png`);
  assert.equal(buildAttachmentName(ID, "image.png", "2024-05-06T09:08:09+02:00").filename, `${DATE}_${ID}_image.png`);
  assert.equal(buildAttachmentName(ID, "image.png", "").filename, `2016-04-30_11-18-25_${ID}_image.png`);
});

test("untrusted names become safe file and folder names", () => {
  const cases = [
    ["my%20pic.PNG", "my pic.png", "png"],
    ["100%.png", "100%.png", "png"],
    ["..%2F..%5Ca%3Cb%3E%3A%22%7C%3F%2A%00.png", ".._.._a_b_______.png", "png"],
    ["x.p%2Fng", "x.p_ng.bin", "bin"],
    ["x.CON", "x.CON.bin", "bin"],
    ["x.lnk", "x.lnk.bin", "bin"],
    ["x.cfg", "x.cfg.bin", "bin"],
    ["x.png%20", "x.png .bin", "bin"],
    ["README", "README.bin", "bin"],
  ];
  for (const [input, name, ext] of cases) {
    assert.deepEqual(buildAttachmentName(ID, input, SENT), { ext, filename: `${DATE}_${ID}_${name}` }, input);
  }
});

test("long names are cut on a character boundary and keep their extension", () => {
  const { filename } = buildAttachmentName(ID, encodeURIComponent("a" + "😀".repeat(200)) + ".png", SENT);
  assert.equal(filename, `${DATE}_${ID}_a${"😀".repeat(24)}.png`);
});
