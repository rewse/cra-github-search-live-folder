"use strict";

const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const test = require("node:test");
const {loadPlugin} = require("./harness.js");

const ROOT = path.join(__dirname, "..");

test("describe returns the folder presentation", () => {
  const {plugin} = loadPlugin();
  const p = plugin.describe({});
  assert.equal(p.folderTitle, "GitHub Search");
  assert.equal(p.menuTitle, "GitHub Search");
  assert.equal(p.icon, "icon.svg");
  assert.deepEqual([...p.filters], []);
  assert.equal(p.setup.key, "search");
  assert.equal(p.setup.allowQuery, true);
  assert.match(p.setup.placeholder, /^https:\/\/github\.com\/issues\?q=/);
  assert.deepEqual(Object.keys(p.statusMessages).sort(),
      ["network", "notSignedIn", "rateLimited", "unexpectedPage"]);
  assert.equal(p.signInSwitch.item, "Required");
});

test("manifest matches the plugin API", () => {
  const m = JSON.parse(fs.readFileSync(path.join(ROOT, "plugin", "manifest.json"), "utf8"));
  // release.yml writes the tag's version before it runs these tests.
  assert.match(m.version, /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/);
  assert.deepEqual(m, {
    id: "rewse.github-search", name: "GitHub Search", version: m.version, apiVersion: 1,
    entry: "main.js", sessionOrigins: ["https://github.com"], command: m.command,
  });
  assert.equal(m.command.title, "New GitHub Search Live Folder");
  assert.ok(m.command.triggers.includes("github"));
});

test("the script does not rely on URL or URLSearchParams", () => {
  const source = fs.readFileSync(path.join(ROOT, "plugin", "main.js"), "utf8");
  assert.doesNotMatch(source, /\bURL(SearchParams)?\s*\(/);
});

test("the icon is a 16 by 16 SVG", () => {
  const svg = fs.readFileSync(path.join(ROOT, "plugin", "icon.svg"), "utf8");
  assert.match(svg, /^<svg\b[^>]*viewBox="0 0 16 16"/);
});

// The icon is GitHub's mark from Primer Octicons, whose MIT license must travel
// with every copy, and the ZIP holds no other file to carry it.
test("the icon carries the Octicons MIT notice", () => {
  const svg = fs.readFileSync(path.join(ROOT, "plugin", "icon.svg"), "utf8");
  assert.match(svg, /Copyright \(c\) \d{4} GitHub Inc\./);
  assert.match(svg, /The above copyright notice and this permission notice shall be included in all\s+copies or substantial portions of the Software\./);
  assert.match(svg, /THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND/);
});

test("describe offers the subtitle choices with Repository by default", () => {
  const groups = JSON.parse(JSON.stringify(loadPlugin().plugin.describe({}).optionGroups));
  assert.deepEqual(groups, [{id: "subtitle", title: "Subtitle", choices: [
    {id: "author", title: "Author"},
    {id: "repository", title: "Repository", enabledByDefault: true},
    {id: "number", title: "Number"},
    {id: "author-repository", title: "Author + Repository"},
    {id: "repository-number", title: "Repository + Number"},
    {id: "author-repository-number", title: "Author + Repository + Number"},
    {id: "none", title: "None"},
  ]}]);
});
