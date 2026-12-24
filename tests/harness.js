"use strict";
// Loads plugin/main.js the way Cra's plugin host does: the script is the body of a
// function that returns the plugin object, and `cra` is its only global. The vm
// context is a bare ECMAScript realm without URL or URLSearchParams, like
// JavaScriptCore inside CraPluginHost.

const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");

const SOURCE = fs.readFileSync(path.join(__dirname, "..", "plugin", "main.js"), "utf8");

/**
 * @param {(url: string, options: object) => {status: number, url: string, body: string}} [fetch]
 * @return {{plugin: object, requests: Array<{url: string, options: object}>}}
 */
function loadPlugin(fetch) {
  const requests = [];
  const sessionFetch = (url, options = {}) => {
    requests.push({url, options});
    if (!fetch) throw new Error("Unexpected session fetch: " + url);
    return fetch(url, options);
  };
  const context = vm.createContext({});
  context.__fetch = sessionFetch;
  const plugin = vm.runInContext(
      "const cra = Object.freeze({session: Object.freeze({fetch: __fetch})});\n" +
      "(function () {\n" + SOURCE + "\n})()", context);
  return {plugin, requests};
}

module.exports = {loadPlugin};
