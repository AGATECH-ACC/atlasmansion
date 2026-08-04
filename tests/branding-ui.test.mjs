import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";

const shellSource = fs.readFileSync("components/onesystem/app-shell.tsx", "utf8");
const loginSource = fs.readFileSync("components/onesystem/login-form.tsx", "utf8");
const layoutSource = fs.readFileSync("app/layout.tsx", "utf8");
const stylesSource = fs.readFileSync("app/globals.css", "utf8");

test("Atlas Maison artwork is installed as the product logo and app icon", () => {
  assert.equal(fs.existsSync("public/brand/atlas-maison-mark.png"), true);
  assert.equal(fs.existsSync("app/icon.png"), true);
  assert.match(shellSource, /src="\/brand\/atlas-maison-mark\.png"/);
  assert.match(loginSource, /src="\/brand\/atlas-maison-mark\.png"/);
  assert.match(layoutSource, /icons:/);
  assert.match(layoutSource, /\/brand\/atlas-maison-mark\.png/);
});

test("admin workspace uses the Atlas brand background treatment", () => {
  assert.match(shellSource, /admin-brand-watermark/);
  assert.match(shellSource, /bg-\[#f8f3f2\]/);
  assert.match(stylesSource, /\.admin-brand-watermark/);
  assert.match(stylesSource, /--primary: #a8171f/);
});
