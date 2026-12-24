# GitHub Search Live Folder for Cra

A live folder for [Cra](https://crabrowser.app/) that fills itself with the issues and pull requests a GitHub search finds. Cra's built-in GitHub folder shows pull requests from three fixed searches; this one takes any search you can run on github.com, such as `is:open assignee:@me`, `is:open label:bug org:octo-org` or `involves:@me sort:updated-desc`.

The plugin reads github.com with the GitHub session of the Space the folder is in. It needs no token, and it sends nothing anywhere but github.com.

## Install

1. Download `cra-github-search-live-folder.zip` from the [latest release](https://github.com/rewse/cra-github-search-live-folder/releases/latest).
2. In Cra, open **Settings → Extensions → Add Plugin…** and choose the ZIP.

## Make a folder

1. Run your search on github.com: on the Issues page (`https://github.com/issues`), the Pull requests page (`https://github.com/pulls`), a repository's Issues or Pull requests tab, or the search page with **Issues** or **Pull requests** selected.
2. Copy the address of the results page.
3. In the Space where you're signed in to GitHub, run **New GitHub Search Live Folder** from the command bar and paste the address.

The folder is named after the query until you rename it. Its rows are grouped by repository, and the folder menu can hide repositories.

The gray line under each row shows the repository by default. To show something else, choose it from **Subtitle** in the folder's menu: Author, Repository, Number, Author + Repository, Repository + Number, Author + Repository + Number, or None. The choice is kept per folder and takes effect at once.

What the folder lists follows the address:

- An Issues page address lists issues and pull requests, unless the query says `is:issue` or `is:pr`.
- A Pull requests page address, or a search with **Pull requests** selected, lists only pull requests. A search with **Issues** selected lists only issues.
- A repository's Issues tab lists that repository's issues, and its Pull requests tab its pull requests.
- Closed issues and merged pull requests are listed unless the query says `is:open`, as on GitHub.
- The order is GitHub's. Add a `sort:` qualifier, such as `sort:updated-desc`, to change it.
- The folder holds at most 100 results.

A folder's search can't be changed after it is created. To change it, choose **Delete Live Folder** from the folder's menu and make a new folder with the new address.

If an organization asks for single sign-on, the folder shows a key; click it to sign in. Turn off **Single Sign-On → Required** in the folder menu if you don't need that organization's results.

## Update

Cra doesn't update plugins and won't install a plugin with an ID it already has. Open **Settings → Extensions**, select GitHub Search, choose **Remove…**, then add the new ZIP. Your folders and their tabs stay.

## Limitations

- github.com only. GitHub Enterprise Server isn't supported.
- The plugin reads GitHub's web pages, as Cra's own GitHub folder does. If GitHub changes them, the folder shows "Failed to update" until the plugin is updated.

## Development

The plugin is `plugin/main.js`, written against Cra's [live folder plugin API](https://github.com/VictorKildahl/cra/blob/main/docs/live-folder-plugins.md). It has no dependencies.

```sh
node --test                              # plugin tests (Node.js 24)
bash scripts/tests/test_release_scripts.sh
scripts/package_plugin.sh                # writes dist/cra-github-search-live-folder.zip
```

## License

[MIT](LICENSE)
