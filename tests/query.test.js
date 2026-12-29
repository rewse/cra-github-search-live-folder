"use strict";

const assert = require("node:assert/strict");
const test = require("node:test");
const {loadPlugin} = require("./harness.js");

const {plugin} = loadPlugin();

const cases = [
  ["https://github.com/issues?q=is%3Aopen+assignee%3A%40me", "is:open assignee:@me"],
  ["https://github.com/issues?q=is%3Aopen%20label%3A%22good%20first%20issue%22", 'is:open label:"good first issue"'],
  ["https://github.com/issues?page=2&q=repo%3Aocto-org%2Fwidgets", "repo:octo-org/widgets"],
  // GitHub rewrites `/issues?q=` in the address bar to `/issues/search?q=`.
  ["https://github.com/issues/search?q=is%3Aopen+user%3Aoctocat", "is:open user:octocat"],
  ["https://github.com/Issues/Search/?q=is%3Aopen", "is:open"],
  ["https://github.com/pulls?q=is%3Aopen+author%3A%40me", "is:open author:@me is:pr"],
  ["https://github.com/pulls?q=is%3Apr+is%3Aopen", "is:pr is:open"],
  ["https://github.com/search?q=repo%3Aocto-org%2Fwidgets&type=issues", "repo:octo-org/widgets is:issue"],
  ["https://github.com/search?type=pullrequests&q=org%3Aocto-org", "org:octo-org is:pr"],
  ["https://github.com/search?q=is%3Aissue+org%3Aocto-org&type=pullrequests", "is:issue org:octo-org"],
  ["https://www.github.com/issues?q=is%3Aopen", "is:open"],
  ["https://GitHub.com/issues?q=is%3Aopen", "is:open"],
  // A repository's own Issues and Pull requests pages search that repository.
  ["https://github.com/octo-org/widgets/issues?q=is%3Aissue+state%3Aopen", "is:issue state:open repo:octo-org/widgets"],
  ["https://github.com/octo-org/widgets/issues?q=state%3Aopen+label%3Abug", "state:open label:bug repo:octo-org/widgets is:issue"],
  ["https://github.com/octo-org/widgets/pulls?q=is%3Apr+is%3Aopen", "is:pr is:open repo:octo-org/widgets"],
  ["https://github.com/octo-org/widgets/pulls?q=repo%3Aocto-org%2Fwidgets+is%3Aopen", "repo:octo-org/widgets is:open is:pr"],
  ["https://github.com/Octo-Org/Widgets/pulls?q=REPO%3Aocto-org%2Fwidgets", "REPO:octo-org/widgets is:pr"],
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
  "https://github.com/octo-org/widgets/discussions?q=is%3Aopen",
  "https://github.com/octo-org/widgets/issues/12?q=is%3Aopen",
  "https://github.com/octo-org/widgets/issues/search?q=is%3Aopen",
  "https://github.com/pulls/search?q=is%3Aopen",
  "https://github.com/search?q=widgets&type=code",
  "https://github.com/search?q=widgets",
  "https://github.com/issues?q=%E0%A4%A",
  "",
];
for (const address of rejected) {
  test("searchQuery rejects " + JSON.stringify(address), () => assert.equal(plugin._searchQuery(address), null));
}
