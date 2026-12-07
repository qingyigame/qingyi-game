import { test } from "node:test";
import assert from "node:assert/strict";
import { noticeText } from "./notice.ts";

test("noticeText", () => {
  assert.equal(noticeText({ text: "第一行\n第二行" }), "第一行\n第二行");
  assert.equal(noticeText({}), "");
  assert.equal(noticeText(null), "");
  assert.equal(noticeText("文字"), "");
  assert.equal(noticeText({ text: 123 }), "");
});
