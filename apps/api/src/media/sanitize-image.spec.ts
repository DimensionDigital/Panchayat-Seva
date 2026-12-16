import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { samplePng, sanitizeImage, sniffImage } from "./sanitize-image";

describe("image sanitiser", () => {
  it("keeps a generated sample PNG and drops a text file", () => {
    const sample = samplePng();
    assert.equal(sniffImage(sample), "image/png");
    const clean = sanitizeImage(sample);
    assert.ok(clean);
    assert.equal(clean?.mime, "image/png");
    assert.equal(sanitizeImage(Buffer.from("not an image")), null);
  });

  it("removes a PNG text chunk", () => {
    const sample = samplePng();
    const iend = sample.lastIndexOf(Buffer.from("IEND"));
    assert.ok(iend > 12);
    const text = Buffer.from("Comment");
    const length = Buffer.alloc(4);
    length.writeUInt32BE(text.length);
    const type = Buffer.from("tEXt");
    const crc = Buffer.alloc(4);
    const chunk = Buffer.concat([length, type, text, crc]);
    const withText = Buffer.concat([sample.subarray(0, iend - 4), chunk, sample.subarray(iend - 4)]);
    const clean = sanitizeImage(withText);
    assert.ok(clean);
    assert.equal(clean?.data.includes(Buffer.from("tEXt")), false);
  });
});
