"use strict";

const assert = require("node:assert/strict");
const {execFileSync} = require("node:child_process");
const path = require("node:path");
const test = require("node:test");

const ROOT = path.join(__dirname, "..");
const ZIP = path.join(ROOT, "dist", "cra-github-search-live-folder.zip");

test("the package holds exactly the plugin files at its root", () => {
  const printed = execFileSync(path.join(ROOT, "scripts", "package_plugin.sh"), {encoding: "utf8"}).trim();
  assert.equal(printed, ZIP);
  const names = execFileSync("unzip", ["-Z1", ZIP], {encoding: "utf8"}).trim().split("\n").sort();
  assert.deepEqual(names, ["icon.svg", "main.js", "manifest.json"]);
  const manifest = execFileSync("unzip", ["-p", ZIP, "manifest.json"], {encoding: "utf8"});
  assert.equal(JSON.parse(manifest).id, "rewse.github-search");
});
