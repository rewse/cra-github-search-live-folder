"use strict";

const assert = require("node:assert/strict");
const test = require("node:test");
const {loadPlugin} = require("./harness.js");

const {plugin} = loadPlugin();

const cases = [
  ["https://github.com/issues?q=is%3Aopen+assignee%3A%40me", "is:open assignee:@me"],
  ["https://github.com/issues?q=is%3Aopen%20label%3A%22good%20first%20issue%22", 'is:open label:"good first issue"'],
  ["https://github.com/issues?page=2&q=repo%3Aocto-org%2Fwidgets", "repo:octo-org/widgets"],
  ["https://github.com/pulls?q=is%3Aopen+author%3A%40me", "is:open author:@me is:pr"],
  ["https://github.com/pulls?q=is%3Apr+is%3Aopen", "is:pr is:open"],
  ["https://github.com/search?q=repo%3Aocto-org%2Fwidgets&type=issues", "repo:octo-org/widgets is:issue"],
  ["https://github.com/search?type=pullrequests&q=org%3Aocto-org", "org:octo-org is:pr"],
  ["https://github.com/search?q=is%3Aissue+org%3Aocto-org&type=pullrequests", "is:issue org:octo-org"],
  ["https://www.github.com/issues?q=is%3Aopen", "is:open"],
  ["https://GitHub.com/issues?q=is%3Aopen", "is:open"],
];
for (const [address, query] of cases) {
  test("searchQuery reads " + address, () => assert.equal(plugin._searchQuery(address), query));
}

const rejected = [
  "https://gitlab.com/issues?q=is%3Aopen",
  "https://github.com.example.com/issues?q=is%3Aopen",
  "http://github.com/issues?q=is%3Aopen",
  "https://github.com/issues",
  "https://github.com/issues?q=+",
  "https://github.com/octo-org/widgets/issues?q=is%3Aopen",
  "https://github.com/search?q=widgets&type=code",
  "https://github.com/search?q=widgets",
  "https://github.com/issues?q=%E0%A4%A",
  "",
];
for (const address of rejected) {
  test("searchQuery rejects " + JSON.stringify(address), () => assert.equal(plugin._searchQuery(address), null));
}
