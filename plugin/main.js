// Cra live folder plugin (API v1): the issues and pull requests that a GitHub
// search finds. Cra runs this file as the body of a function in a sandboxed
// JavaScriptCore process; `cra.session.fetch` is its only way out, and there is
// no URL, URLSearchParams or DOM.

const presentation = {
    folderTitle: "GitHub Search", menuTitle: "GitHub Search", icon: "icon.svg",
    filters: [],
    groups: {title: "Repositories", description: "This list is generated based on the current search results."},
    optionGroups: [{
        id: "subtitle", title: "Subtitle",
        choices: [
            {id: "author", title: "Author"},
            {id: "repository", title: "Repository", enabledByDefault: true},
            {id: "number", title: "Number"},
            {id: "author-repository", title: "Author + Repository"},
            {id: "repository-number", title: "Repository + Number"},
            {id: "author-repository-number", title: "Author + Repository + Number"},
            {id: "none", title: "None"}
        ]
    }],
    setup: {
        key: "search",
        allowQuery: true,
        title: "Add a GitHub Search Live Folder",
        message: "Search issues or pull requests on github.com, then paste the address of the results page.",
        placeholder: "https://github.com/issues?q=is%3Aopen+assignee%3A%40me",
        defaultValue: "",
        invalidTitle: "That isn’t a GitHub search address",
        invalidMessage: "Paste the address of a github.com search, like https://github.com/issues?q=is%3Aopen."
    },
    signInSwitch: {title: "Single Sign-On", item: "Required", note: "SSO ensures all of your organizations’ results appear"},
    statusMessages: {
        notSignedIn: "Not signed in to GitHub",
        rateLimited: "GitHub rate limit exceeded",
        unexpectedPage: "Failed to update: paste a github.com search address into a new folder",
        network: "Failed to update: GitHub can’t be reached"
    }
};

const MAX_ITEMS = 100;
const HEADERS = {Accept: "application/json", "X-Requested-With": "XMLHttpRequest", "GitHub-Verified-Fetch": "true"};

let currentState = {};
function fail(code) { throw Object.assign(new Error(code), {state: currentState}); }
function matches(pattern, text) { return [...text.matchAll(pattern)]; }
function date(value) {
    const seconds = typeof value === "string" ? Date.parse(value) / 1000 : NaN;
    return Number.isFinite(seconds) ? seconds : null;
}

// Organisations whose results wait for SAML single sign-on: GitHub's JSON names
// them in `protected_org_logins` or `sso_organizations`, pages link to /orgs/<org>/sso.
function ssoOrganizations(body) {
    const orgs = matches(/\/orgs\/([A-Za-z0-9_.-]+)\/sso/g, body).map(m => m[1]);
    for (const m of matches(/"protected_org_logins"\s*:\s*\[([^\]]*)\]/g, body))
        orgs.push(...matches(/"([A-Za-z0-9_.-]+)"/g, m[1]).map(v => v[1]));
    for (const m of matches(/"sso_organizations"\s*:\s*\[([^\]]*)\]/g, body))
        orgs.push(...matches(/"login"\s*:\s*"([A-Za-z0-9_.-]+)"/g, m[1]).map(v => v[1]));
    return orgs;
}

// The parts of each row's subtitle, per choice of the folder's Subtitle menu.
const SUBTITLES = {
    author: {author: true}, repository: {repository: true}, number: {number: true},
    "author-repository": {author: true, repository: true},
    "repository-number": {repository: true, number: true},
    "author-repository-number": {author: true, repository: true, number: true},
    none: {}
};
const DEFAULT_SUBTITLE = "repository";

/** "octocat · octo-org/widgets#123" or a part of it; null when nothing is left. */
function subtitle(parts, author, repository, number) {
    const location = (parts.repository ? repository : "") + (parts.number ? "#" + number : "");
    const shown = [parts.author ? author : null, location].filter(part => part);
    return shown.length ? shown.join(" · ") : null;
}

/** One dashboard result as a folder item, or null when it is not a github.com issue or pull request. */
function parseItem(d, parts) {
    if (!d || typeof d !== "object" || !Number.isInteger(d.number) || typeof d.title !== "string") return null;
    const m = /^https:\/\/github\.com\/([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+)\/(issues|pull)\/(\d+)$/.exec(d.permalink ?? "");
    if (!m || Number(m[4]) !== d.number) return null;
    // `title` is plain text; `titleHtml` is the escaped and marked-up copy.
    const title = d.title.replace(/\s+/g, " ").trim();
    if (!title) return null;
    const details = {};
    if (typeof d.isDraft === "boolean") details.draft = d.isDraft;
    if (Number.isInteger(d.commentCount) && d.commentCount >= 0) details.commentCount = d.commentCount;
    if (Array.isArray(d.labels)) {
        const labels = d.labels.filter(label => label && typeof label.name === "string" && label.name.trim())
            .slice(0, 10).map(label => ({name: label.name, ...(typeof label.color === "string" ? {color: label.color} : {})}));
        if (labels.length) details.labels = labels;
    }
    if (Number.isInteger(d.taskListItemCount) && d.taskListItemCount > 0 && Number.isInteger(d.completeTaskListItemCount) &&
        d.completeTaskListItemCount >= 0 && d.completeTaskListItemCount <= d.taskListItemCount)
        details.tasks = {done: d.completeTaskListItemCount, total: d.taskListItemCount};
    const url = d.permalink;
    const author = d.author?.displayLogin ?? d.author?.login;
    return {
        id: url, url, title, subtitle: subtitle(parts, typeof author === "string" ? author : null, m[1] + "/" + m[2], d.number),
        group: m[1] + "/" + m[2],
        createdAt: date(d.createdAt), updatedAt: date(d.updatedAt),
        ...(m[3] === "pull" && typeof d.headSha === "string" && /^[0-9a-f]{40}$/i.test(d.headSha) ? {revision: d.headSha} : {}),
        ...(Object.keys(details).length ? {details} : {})
    };
}

/** One page of the issues dashboard: its results, page count and SSO organisations. */
function readPage(query, number) {
    const response = cra.session.fetch("https://github.com/issues?q=" + encodeURIComponent(query) + "&page=" + number, {headers: HEADERS});
    const body = String(response.body ?? "");
    const path = String(response.url ?? "").replace(/^https?:\/\/[^/]+/, "").split(/[?#]/)[0];
    const enterprise = /^\/enterprises\/([^/]+)\/sso$/.exec(path)?.[1];
    if (enterprise) currentState.enterprise = enterprise;
    if (response.status === 0) fail("network");
    if (path === "/login" || path.startsWith("/session") || /^\/(enterprises|orgs)\/[^/]+\/sso$/.test(path)) fail("notSignedIn");
    if (response.status === 429 || (response.status === 403 && /rate limit/i.test(body))) fail("rateLimited");
    if (response.status === 401 || body.includes('"logged_in":false')) fail("notSignedIn");
    if (response.status < 200 || response.status >= 300) fail("unexpectedPage");
    let root;
    try { root = JSON.parse(body); } catch (_) { fail("unexpectedPage"); }
    const route = root?.payload?.issuesDashboardSurfaceContentRoute;
    if (!route || !Array.isArray(route.results) || route.error) fail("unexpectedPage");
    const totalPages = Number(route.pageInfo?.totalPages);
    return {results: route.results, totalPages: Number.isInteger(totalPages) ? totalPages : 1, sso: ssoOrganizations(body)};
}

function refresh(input) {
    currentState = {...input.state};
    const query = searchQuery(input.settings?.search);
    if (!query) fail("unexpectedPage");
    const choice = input.settings?.subtitle;
    const parts = SUBTITLES[Object.prototype.hasOwnProperty.call(SUBTITLES, choice) ? choice : DEFAULT_SUBTITLE];
    const items = new Map(), sso = [];
    for (let number = 1; items.size < MAX_ITEMS; number++) {
        const page = readPage(query, number);
        sso.push(...page.sso);
        for (const result of page.results) {
            const item = parseItem(result, parts);
            if (item && !items.has(item.url) && items.size < MAX_ITEMS) items.set(item.url, item);
        }
        if (!page.results.length || number >= page.totalPages) break;
    }
    const orgs = input.settings?.signInRequired === "false" ? [] : [...new Set(sso)].sort();
    const groups = input.groups ?? [];
    // Cra closes tabs that left the results without their grace period when the
    // settings differ from the last successful fetch's. A Subtitle switch changes
    // only how rows look, so that refresh keeps every repository's tabs. The raw
    // setting is compared, as Cra does, and saved only with a successful snapshot,
    // because Cra keeps comparing against the last successful fetch.
    const subtitleSetting = typeof choice === "string" ? choice : "";
    const subtitleSwitched = typeof currentState.subtitle === "string"
        ? currentState.subtitle !== subtitleSetting : subtitleSetting !== "";
    return {
        items: [...items.values()],
        actions: orgs.map(org => ({title: "Sign In to " + org + " with SSO…", url: "https://github.com/orgs/" + org + "/sso"})),
        actionMessage: orgs.length ? "SSO ensures all of your organizations’ results appear" : null,
        warning: orgs.length ? "Login with SSO to unlock this folder" : null,
        preservedGroups: subtitleSwitched ? groups
            : groups.filter(group => orgs.some(org => group.toLowerCase().startsWith(org.toLowerCase() + "/"))),
        state: {...currentState, subtitle: subtitleSetting},
        folderTitle: query
    };
}

// Search pages whose URL already implies a type: `/pulls` and `type=pullrequests`
// list pull requests only, `type=issues` issues only. The issues dashboard this
// plugin reads lists both, so the type goes into the query.
const PAGE_TYPES = {pulls: "is:pr", "search:issues": "is:issue", "search:pullrequests": "is:pr"};

function decodeParameter(value) {
    try { return decodeURIComponent(value.replace(/\+/g, " ")); } catch (_) { return null; }
}

/**
 * The search query of a github.com issues, issues/search, pulls or search address, or null.
 * A repository's own Issues and Pull requests pages search that repository.
 * @param {string} address
 * @return {?string}
 */
function searchQuery(address) {
    const m = /^https:\/\/(?:www\.)?github\.com\/(?:([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+)\/)?(issues(?:\/search)?|pulls|search)\/?\?([^#]*)(?:#.*)?$/i
        .exec(String(address ?? ""));
    if (!m) return null;
    const [, owner, repo, pageName, parameterText] = m;
    // GitHub shows the issues dashboard's `/issues?q=` as `/issues/search?q=`.
    const dashboardSearch = pageName.toLowerCase() === "issues/search";
    if (owner && dashboardSearch) return null;
    const page = dashboardSearch ? "issues" : pageName.toLowerCase();
    if (owner && page === "search") return null;
    const parameters = {};
    for (const pair of parameterText.split("&")) {
        const separator = pair.indexOf("=");
        if (separator < 0) continue;
        const name = decodeParameter(pair.slice(0, separator));
        const value = decodeParameter(pair.slice(separator + 1));
        if (name === null || value === null) return null;
        if (!(name in parameters)) parameters[name] = value;
    }
    let query = (parameters.q ?? "").trim();
    if (!query) return null;
    if (owner && !/(^|\s)repo:/i.test(query)) query += " repo:" + owner + "/" + repo;
    // A repository's Issues page lists issues only, as the dashboard's does not.
    const key = page === "search" ? "search:" + (parameters.type ?? "").toLowerCase() : owner && page === "issues" ? "search:issues" : page;
    if (page === "search" && !(key in PAGE_TYPES)) return null;
    const type = PAGE_TYPES[key];
    return type && !/(^|\s)is:(pr|issue)(\s|$)/i.test(query) ? query + " " + type : query;
}

function signIn(input) {
    const search = searchQuery(input.settings?.search) ? input.settings.search.replace(/^https:\/\/(?:www\.)?github\.com/i, "https://github.com")
        : "https://github.com/issues";
    const enterprise = input.state?.enterprise;
    return {
        title: "Sign In to GitHub…", warning: "Sign back in to GitHub.",
        emptyText: "Issues and pull requests that match this search will show up here",
        failureText: "We’re having trouble connecting to GitHub; click here to open the search.",
        failureURL: search, instanceLabel: "GitHub",
        url: enterprise ? "https://github.com/enterprises/" + encodeURIComponent(enterprise) + "/sso"
            : "https://github.com/login?return_to=" + encodeURIComponent(search.slice("https://github.com".length))
    };
}

// A new issue or pull request shows up in search a few seconds after it is created.
function pageChanged(input) {
    const url = String(input.url ?? ""), previous = String(input.previousURL ?? "");
    const enterprise = /^https:\/\/github\.com\/enterprises\/([^/?#]+)\/sso(?:[?#]|$)/.exec(url)?.[1];
    const item = /^https:\/\/github\.com\/([^/]+\/[^/]+)\/(issues|pull)\/\d+(?:[/?#]|$)/.exec(url);
    const origin = item ? "https://github.com/" + item[1] + "/" : null;
    const created = item && (item[2] === "issues" ? previous.startsWith(origin + "issues/new")
        : previous.startsWith(origin + "compare"));
    return {
        state: enterprise ? {...input.state, enterprise} : input.state ?? {},
        refreshAfter: created ? [5, 45] : [],
        checkSignIn: url.startsWith("https://github.com/")
    };
}

return {
    describe() { return presentation; },
    refresh, signIn, pageChanged,
    _searchQuery: searchQuery
};
