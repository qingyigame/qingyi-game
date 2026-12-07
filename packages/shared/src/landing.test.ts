import { test } from "node:test";
import assert from "node:assert/strict";
import { detectDevice, orderDownloads, parseClick } from "./landing.ts";

const A = "https://a", I = "https://i", P = "https://p";
const keys = (r: { button: string; primary: boolean }[]) => r.map((x) => `${x.button}${x.primary ? "*" : ""}`).join(",");

test("detectDevice", () => {
  assert.equal(detectDevice("Mozilla/5.0 (Linux; Android 14; Pixel 8)"), "android");
  assert.equal(detectDevice("Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)"), "ios");
  assert.equal(detectDevice("Mozilla/5.0 (iPad; CPU OS 17_0 like Mac OS X)"), "desktop"); // 设计文档：iPad 当电脑
  assert.equal(detectDevice("Mozilla/5.0 (Windows NT 10.0; Win64; x64)"), "desktop");
  assert.equal(detectDevice(""), "desktop");
});
test("安卓手机：安卓最亮排第一", () => assert.equal(keys(orderDownloads("android", { android: A, ios: I, pc: P })), "android*,ios,pc"));
test("iPhone：iOS 最亮排第一", () => assert.equal(keys(orderDownloads("ios", { android: A, ios: I, pc: P })), "ios*,android,pc"));
test("电脑有 PC：PC 最亮排第一", () => assert.equal(keys(orderDownloads("desktop", { android: A, ios: I, pc: P })), "pc*,android,ios"));
test("电脑没 PC：安卓 iOS 一样大", () => assert.equal(keys(orderDownloads("desktop", { android: A, ios: I })), "android*,ios*"));
test("设备对应的链接没填：按安卓、iOS、PC，第一个最亮", () => assert.equal(keys(orderDownloads("android", { ios: I, pc: P })), "ios*,pc"));
test("一个链接都没有", () => assert.deepEqual(orderDownloads("ios", { android: null, ios: "" }), []));
test("只有一个", () => assert.equal(keys(orderDownloads("desktop", { ios: I })), "ios*"));
test("href 原样返回", () => assert.deepEqual(orderDownloads("ios", { ios: I }), [{ button: "ios", href: I, primary: true }]));

test("parseClick：合法", () =>
  assert.deepEqual(parseClick('{"game_id":3,"button":"pc","device":"desktop"}'), { game_id: 3, button: "pc", device: "desktop" }));
test("parseClick：不合法一律 null", () => {
  for (const s of [
    "", "not json", "null", "[]",
    '{"game_id":0,"button":"pc","device":"desktop"}',
    '{"game_id":1.5,"button":"pc","device":"desktop"}',
    '{"game_id":"1","button":"pc","device":"desktop"}',
    '{"game_id":1,"button":"qq","device":"desktop"}',
    '{"game_id":1,"button":"pc","device":"tablet"}',
    '{"game_id":1,"button":"pc","device":"desktop","x":"' + "a".repeat(300) + '"}',
  ]) assert.equal(parseClick(s), null, s.slice(0, 60));
});
