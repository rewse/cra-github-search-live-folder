// Cra live folder plugin (API v1): the issues and pull requests that a GitHub
// search finds. Cra runs this file as the body of a function in a sandboxed
// JavaScriptCore process; `cra.session.fetch` is its only way out, and there is
// no URL, URLSearchParams or DOM.

const presentation = {
    folderTitle: "GitHub Search", menuTitle: "GitHub Search", icon: "icon.svg",
    filters: [],
    groups: {title: "Repositories", description: "This list is generated based on the current search results."},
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

function refresh() { throw new Error("unexpectedPage"); }

// Search pages whose URL already implies a type: `/pulls` and `type=pullrequests`
// list pull requests only, `type=issues` issues only. The issues dashboard this
// plugin reads lists both, so the type goes into the query.
const PAGE_TYPES = {pulls: "is:pr", "search:issues": "is:issue", "search:pullrequests": "is:pr"};

function decodeParameter(value) {
    try { return decodeURIComponent(value.replace(/\+/g, " ")); } catch (_) { return null; }
}

/**
 * The search query of a github.com issues, pulls or search address, or null.
 * @param {string} address
 * @return {?string}
 */
function searchQuery(address) {
    const m = /^https:\/\/(?:www\.)?github\.com\/(issues|pulls|search)\/?\?([^#]*)(?:#.*)?$/i.exec(String(address ?? ""));
    if (!m) return null;
    const parameters = {};
    for (const pair of m[2].split("&")) {
        const separator = pair.indexOf("=");
        if (separator < 0) continue;
        const name = decodeParameter(pair.slice(0, separator));
        const value = decodeParameter(pair.slice(separator + 1));
        if (name === null || value === null) return null;
        if (!(name in parameters)) parameters[name] = value;
    }
    const query = (parameters.q ?? "").trim();
    if (!query) return null;
    const page = m[1].toLowerCase();
    const key = page === "search" ? "search:" + (parameters.type ?? "").toLowerCase() : page;
    if (page === "search" && !(key in PAGE_TYPES)) return null;
    const type = PAGE_TYPES[key];
    return type && !/(^|\s)is:(pr|issue)(\s|$)/i.test(query) ? query + " " + type : query;
}

return {
    describe() { return presentation; },
    refresh,
    _searchQuery: searchQuery
};
