"use strict";
// Made-up responses in the shape of github.com/issues?q=... answering a signed-in
// session with Accept: application/json.

function issue(overrides = {}) {
  const number = overrides.number ?? 1;
  return {
    itemType: "issue", assignees: [], author: {displayLogin: "octocat"}, closed: false, closedAt: null,
    commentCount: 0, createdAt: "2026-12-01T10:00:00+09:00", labels: [], id: "I_" + number,
    issueType: null, milestone: null, number, permalink: "https://github.com/octo-org/widgets/issues/" + number,
    repoNameWithOwner: "octo-org/widgets", state: "OPEN", stateReason: null, title: "Issue " + number,
    titleHtml: "Issue " + number, updatedAt: "2026-12-02T10:00:00+09:00",
    ...overrides,
  };
}

function pullRequest(overrides = {}) {
  const number = overrides.number ?? 2;
  return {
    itemType: "pull_request", assignees: [], author: {displayLogin: "octocat"}, commentCount: 0,
    closedAt: null, createdAt: "2026-12-03T10:00:00+09:00", displayState: "OPEN",
    headSha: "0123456789abcdef0123456789abcdef01234567", labels: [], id: "PR_" + number, isDraft: false,
    mergedAt: null, number, permalink: "https://github.com/octo-org/widgets/pull/" + number,
    repoNameWithOwner: "octo-org/widgets", state: "OPEN", taskListItemCount: 0, completeTaskListItemCount: 0,
    title: "Pull request " + number, titleHtml: "Pull request " + number, updatedAt: "2026-12-04T10:00:00+09:00",
    ...overrides,
  };
}

function page(results, {currentPage = 1, totalPages = 1} = {}, extra = {}) {
  return JSON.stringify({
    meta: {title: "Issues"},
    payload: {
      issuesDashboardSurfaceContentRoute: {
        results, pageInfo: {currentPage, totalPages, totalCount: results.length * totalPages},
        error: null, queryWarning: null,
      },
    },
    ...extra,
  });
}

function respond(body, {status = 200, url = "https://github.com/issues?q=is%3Aopen"} = {}) {
  return {status, url, body};
}

module.exports = {issue, page, pullRequest, respond};
