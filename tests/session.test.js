"use strict";

const assert = require("node:assert/strict");
const test = require("node:test");
const {loadPlugin} = require("./harness.js");

const {plugin} = loadPlugin();
const SEARCH = "https://github.com/issues?q=is%3Aopen";
const REPO = "https://github.com/octo-org/widgets";

function plainCopy(value) { return JSON.parse(JSON.stringify(value)); }

test("signIn returns to the search", () => {
  const s = plugin.signIn({settings: {search: SEARCH}, state: {}});
  assert.equal(s.title, "Sign In to GitHub…");
  assert.equal(s.warning, "Sign back in to GitHub.");
  assert.equal(s.url, "https://github.com/login?return_to=" + encodeURIComponent("/issues?q=is%3Aopen"));
  assert.equal(s.failureURL, SEARCH);
  assert.equal(s.failureText, "We’re having trouble connecting to GitHub; click here to open the search.");
  assert.equal(s.instanceLabel, "GitHub");
  assert.equal(s.emptyText, "Issues and pull requests that match this search will show up here");
});

test("signIn without a usable search returns to the issues dashboard", () => {
  const s = plugin.signIn({settings: {search: "https://gitlab.com/x?q=y"}, state: {}});
  assert.equal(s.url, "https://github.com/login?return_to=%2Fissues");
  assert.equal(s.failureURL, "https://github.com/issues");
});

test("signIn goes to the enterprise SSO page when one is known", () => {
  const s = plugin.signIn({settings: {search: SEARCH}, state: {enterprise: "octo-ent"}});
  assert.equal(s.url, "https://github.com/enterprises/octo-ent/sso");
});

test("pageChanged refreshes after creating an issue or a pull request", () => {
  const changed = (url, previousURL) => plainCopy(plugin.pageChanged({url, previousURL, settings: {search: SEARCH}, state: {a: "b"}}));
  assert.deepEqual(changed(REPO + "/issues/12", REPO + "/issues/new"), {state: {a: "b"}, refreshAfter: [5, 45], checkSignIn: true});
  assert.deepEqual(changed(REPO + "/issues/12", REPO + "/issues/new/choose"), {state: {a: "b"}, refreshAfter: [5, 45], checkSignIn: true});
  assert.deepEqual(changed(REPO + "/pull/13", REPO + "/compare/main...topic"), {state: {a: "b"}, refreshAfter: [5, 45], checkSignIn: true});
  assert.deepEqual(changed(REPO + "/issues/12", REPO + "/issues"), {state: {a: "b"}, refreshAfter: [], checkSignIn: true});
  assert.deepEqual(changed(REPO + "/issues/12", "https://github.com/other/repo/issues/new"),
      {state: {a: "b"}, refreshAfter: [], checkSignIn: true});
});

test("pageChanged remembers an enterprise SSO page", () => {
  const out = plainCopy(plugin.pageChanged({url: "https://github.com/enterprises/octo-ent/sso", previousURL: null,
    settings: {search: SEARCH}, state: {}}));
  assert.deepEqual(out, {state: {enterprise: "octo-ent"}, refreshAfter: [], checkSignIn: true});
});
