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

return {
    describe() { return presentation; },
    refresh
};
