"use strict";

const assert = require("node:assert/strict");
const test = require("node:test");
const {issue, page, pullRequest, respond} = require("./fixtures.js");
const {loadPlugin} = require("./harness.js");

const SEARCH = "https://github.com/issues?q=is%3Aopen";
const HEADERS = {Accept: "application/json", "X-Requested-With": "XMLHttpRequest", "GitHub-Verified-Fetch": "true"};

// Runs refresh with one response per request, in order, and returns its JSON-plain result.
function refreshWith(responses, input = {}) {
  const queue = [...responses];
  const loaded = loadPlugin(() => {
    if (!queue.length) throw new Error("No more responses");
    return queue.shift();
  });
  const out = loaded.plugin.refresh({settings: {search: SEARCH}, filters: [], state: {}, groups: [], ...input});
  return {out: JSON.parse(JSON.stringify(out)), requests: loaded.requests};
}

function results(count, start = 1) {
  return Array.from({length: count}, (_, i) => issue({number: start + i}));
}

test("titles are plain text, kept as GitHub sends them", () => {
  const {out} = refreshWith([respond(page([
    issue({number: 1, title: "Support Option<T> in <details> blocks"}),
    issue({number: 2, title: "Window & sidebar  turn\ntoo bright"}),
    issue({number: 3, title: "<br>"}),
    issue({number: 4, title: "   "}),
  ]))]);
  assert.deepEqual(out.items.map((i) => i.title),
      ["Support Option<T> in <details> blocks", "Window & sidebar turn too bright", "<br>"]);
});

test("maps issues and pull requests to items in GitHub's order", () => {
  const {out} = refreshWith([respond(page([
    issue({number: 7, title: "Fix & ship"}),
    pullRequest({number: 9, isDraft: true, commentCount: 4,
      labels: [{name: "bug", color: "d73a4a"}, {name: " "}], taskListItemCount: 3, completeTaskListItemCount: 1}),
  ]))]);
  assert.deepEqual(out.items.map((i) => i.url),
      ["https://github.com/octo-org/widgets/issues/7", "https://github.com/octo-org/widgets/pull/9"]);
  assert.equal(out.items[0].title, "Fix & ship");
  assert.equal(out.items[0].revision, undefined);
  const pr = out.items[1];
  assert.equal(pr.id, pr.url);
  assert.equal(pr.subtitle, "octo-org/widgets");
  assert.equal(pr.group, "octo-org/widgets");
  assert.equal(pr.revision, "0123456789abcdef0123456789abcdef01234567");
  assert.deepEqual(pr.details,
      {draft: true, commentCount: 4, labels: [{name: "bug", color: "d73a4a"}], tasks: {done: 1, total: 3}});
  assert.equal(pr.createdAt, Date.parse("2026-12-03T10:00:00+09:00") / 1000);
  assert.equal(pr.updatedAt, Date.parse("2026-12-04T10:00:00+09:00") / 1000);
  assert.equal(out.folderTitle, "is:open");
  assert.deepEqual(out.actions, []);
  assert.deepEqual(out.preservedGroups, []);
});

test("closed and merged results stay when the query asks for them", () => {
  const {out} = refreshWith([respond(page([
    issue({number: 1, state: "CLOSED", closed: true}),
    pullRequest({number: 2, state: "MERGED", mergedAt: "2026-12-05T10:00:00+09:00"}),
  ]))]);
  assert.equal(out.items.length, 2);
});

test("requests each page with the session headers and stops at totalPages", () => {
  const {out, requests} = refreshWith([
    respond(page(results(25), {currentPage: 1, totalPages: 2})),
    respond(page(results(3, 26), {currentPage: 2, totalPages: 2})),
  ]);
  assert.equal(requests.length, 2);
  assert.equal(requests[0].url, "https://github.com/issues?q=is%3Aopen&page=1");
  assert.equal(requests[1].url, "https://github.com/issues?q=is%3Aopen&page=2");
  assert.deepEqual({...requests[0].options.headers}, HEADERS);
  assert.equal(out.items.length, 28);
});

test("encodes the query the address implies", () => {
  const {requests} = refreshWith([respond(page([], {totalPages: 0}))],
      {settings: {search: "https://github.com/pulls?q=is%3Aopen+label%3A%22needs+review%22"}});
  assert.equal(requests[0].url,
      "https://github.com/issues?q=" + encodeURIComponent('is:open label:"needs review" is:pr') + "&page=1");
});

test("stops after 100 items", () => {
  const pages = [1, 2, 3, 4, 5].map((n) => respond(page(results(25, (n - 1) * 25 + 1), {currentPage: n, totalPages: 9})));
  const {out, requests} = refreshWith(pages);
  assert.equal(requests.length, 4);
  assert.equal(out.items.length, 100);
});

test("an empty result is an empty folder", () => {
  const {out, requests} = refreshWith([respond(page([], {currentPage: 1, totalPages: 0}))]);
  assert.deepEqual(out.items, []);
  assert.equal(requests.length, 1);
});

test("drops results whose permalink is not a github.com issue or pull request", () => {
  const {out} = refreshWith([respond(page([
    issue({number: 1, permalink: "https://ghe.example.com/octo-org/widgets/issues/1"}),
    issue({number: 2, permalink: "https://github.com/octo-org/widgets/discussions/2"}),
    issue({number: 3, permalink: "https://github.com/octo-org/widgets/issues/30"}),
    issue({number: 4, title: ""}),
    issue({number: 5, permalink: null}),
    "not an object",
    issue({number: 6}),
  ]))]);
  assert.deepEqual(out.items.map((i) => i.url), ["https://github.com/octo-org/widgets/issues/6"]);
});

test("a duplicate across pages appears once", () => {
  const {out} = refreshWith([
    respond(page(results(25), {currentPage: 1, totalPages: 2})),
    respond(page([issue({number: 25}), issue({number: 26})], {currentPage: 2, totalPages: 2})),
  ]);
  assert.equal(out.items.length, 26);
});

test("a failure on a later page fails the refresh", () => {
  assert.throws(() => refreshWith([
    respond(page(results(25), {currentPage: 1, totalPages: 2})),
    respond("", {status: 500}),
  ]), {message: "unexpectedPage"});
});

for (const [name, response, code] of [
  ["a redirect to the login page", respond("<html></html>", {url: "https://github.com/login?return_to=%2Fissues"}), "notSignedIn"],
  ["a redirect to an organisation's SSO", respond("<html></html>", {url: "https://github.com/orgs/octo-org/sso"}), "notSignedIn"],
  ["signed-out JSON", respond('{"logged_in":false}'), "notSignedIn"],
  ["401", respond("", {status: 401}), "notSignedIn"],
  ["429", respond("", {status: 429}), "rateLimited"],
  ["403 with a rate limit", respond("API rate limit exceeded", {status: 403}), "rateLimited"],
  ["status 0", respond("", {status: 0}), "network"],
  ["an HTML page", respond("<!DOCTYPE html><html></html>"), "unexpectedPage"],
  ["JSON without the dashboard route", respond('{"payload":{}}'), "unexpectedPage"],
  ["a dashboard error", respond(JSON.stringify({payload: {issuesDashboardSurfaceContentRoute: {results: [], error: "Bad query"}}})), "unexpectedPage"],
]) {
  test("refresh fails with " + code + " on " + name, () => assert.throws(() => refreshWith([response]), {message: code}));
}

test("an enterprise SSO redirect keeps the enterprise in the error state", () => {
  let error;
  try {
    refreshWith([respond("<html></html>", {url: "https://github.com/enterprises/octo-ent/sso"})]);
  } catch (e) {
    error = e;
  }
  assert.equal(error.message, "notSignedIn");
  assert.deepEqual({...error.state}, {enterprise: "octo-ent"});
});

test("an unusable address fails without a request", () => {
  for (const search of ["https://gitlab.com/x?q=is%3Aopen", undefined]) {
    const loaded = loadPlugin(() => assert.fail("no request expected"));
    assert.throws(() => loaded.plugin.refresh({settings: {search}, filters: [], state: {}, groups: []}),
        {message: "unexpectedPage"});
    assert.equal(loaded.requests.length, 0);
  }
});

test("SSO organisations become sign-in actions", () => {
  const body = page([issue()], {}, {protected_org_logins: ["octo-org"]});
  const groups = ["octo-org/widgets", "other/repo"];
  const {out} = refreshWith([respond(body)], {groups});
  assert.deepEqual(out.actions, [{title: "Sign In to octo-org with SSO…", url: "https://github.com/orgs/octo-org/sso"}]);
  assert.equal(out.warning, "Login with SSO to unlock this folder");
  assert.equal(out.actionMessage, "SSO ensures all of your organizations’ results appear");
  assert.deepEqual(out.preservedGroups, ["octo-org/widgets"]);

  const off = refreshWith([respond(body)], {groups, settings: {search: SEARCH, signInRequired: "false"}}).out;
  assert.deepEqual(off.actions, []);
  assert.equal(off.warning, null);
  assert.deepEqual(off.preservedGroups, []);
});

for (const [choice, known, unknown] of [
  ["author", "octocat", null],
  ["repository", "octo-org/widgets", "octo-org/widgets"],
  ["number", "#123", "#124"],
  ["author-repository", "octocat · octo-org/widgets", "octo-org/widgets"],
  ["repository-number", "octo-org/widgets#123", "octo-org/widgets#124"],
  ["author-repository-number", "octocat · octo-org/widgets#123", "octo-org/widgets#124"],
  ["none", null, null],
  [undefined, "octo-org/widgets", "octo-org/widgets"],
  ["bogus", "octo-org/widgets", "octo-org/widgets"],
]) {
  test("subtitle " + choice, () => {
    const {out} = refreshWith([respond(page([issue({number: 123}), issue({number: 124, author: null})]))],
        {settings: {search: SEARCH, ...(choice === undefined ? {} : {subtitle: choice})}});
    assert.deepEqual(out.items.map((i) => i.subtitle), [known, unknown]);
  });
}

// Cra closes tabs that left the results without its usual grace period when a
// folder's settings changed since the last fetch, so a Subtitle switch, which
// changes only how rows look, keeps every repository's tabs for that refresh.
test("a subtitle switch keeps every repository's tabs for that refresh", () => {
  const groups = ["octo-org/widgets", "octo-org/gadgets"];
  const {out} = refreshWith([respond(page([issue()]))],
      {settings: {search: SEARCH, subtitle: "author"}, state: {subtitle: "repository"}, groups});
  assert.deepEqual(out.preservedGroups, groups);
  assert.equal(out.state.subtitle, "author");
});

test("a subtitle picked before this version's first refresh counts as a switch", () => {
  const groups = ["octo-org/widgets"];
  const {out} = refreshWith([respond(page([issue()]))],
      {settings: {search: SEARCH, subtitle: "number"}, state: {}, groups});
  assert.deepEqual(out.preservedGroups, groups);
  assert.equal(out.state.subtitle, "number");
});

test("an unchanged subtitle keeps Cra's usual retention", () => {
  const groups = ["octo-org/widgets"];
  for (const [settings, state] of [
    [{search: SEARCH, subtitle: "author"}, {subtitle: "author"}],
    [{search: SEARCH}, {}],
    [{search: SEARCH}, {subtitle: ""}],
  ]) {
    const {out} = refreshWith([respond(page([issue()]))], {settings, state, groups});
    assert.deepEqual(out.preservedGroups, []);
    assert.equal(out.state.subtitle, settings.subtitle ?? "");
  }
});

test("a subtitle switch keeps the enterprise state and SSO groups", () => {
  const body = page([issue()], {}, {protected_org_logins: ["octo-org"]});
  const {out} = refreshWith([respond(body)], {
    settings: {search: SEARCH, subtitle: "none"}, state: {subtitle: "author", enterprise: "octo-ent"},
    groups: ["octo-org/widgets", "other/repo"],
  });
  assert.deepEqual(out.preservedGroups, ["octo-org/widgets", "other/repo"]);
  assert.deepEqual(out.state, {subtitle: "none", enterprise: "octo-ent"});
});

test("a failed refresh after a subtitle switch keeps the old subtitle in its state", () => {
  let error;
  try {
    refreshWith([respond("", {status: 500})],
        {settings: {search: SEARCH, subtitle: "author"}, state: {subtitle: "repository"}, groups: []});
  } catch (e) {
    error = e;
  }
  assert.equal(error.message, "unexpectedPage");
  assert.deepEqual({...error.state}, {subtitle: "repository"});
});
