# KJT Finance on Flathub

Two versions from the same code:
- **Self-updating** (the files in the `releases` branch): updates itself, as before.
- **Flathub**: built by Flathub from `flathub/today.knowingjesus.Invest.yml`. That build adds the file
  `/app/share/kjt-invest/flathub`, which switches the app's own updater off; GNOME Software updates it.
  Both share the app ID `today.knowingjesus.Invest`, so one computer has one or the other (the data is the same).

The workflow "Flathub check" (Actions tab) builds the Flathub version and runs Flathub's own checker.

## Sending it to Flathub
1. **The website must answer.** Flathub opens https://knowingjesus.today to check the app ID; today the site answers
   "403 Forbidden" to automated visitors. Allow it (in the site's firewall or security plugin).
2. **Fork** https://github.com/flathub/flathub (untick "Copy the main branch only").
3. In the fork, a branch from `new-pr` gets `today.knowingjesus.Invest.yml` from this folder.
4. **Pull request** from that branch to `flathub/flathub` `new-pr`, titled `Add today.knowingjesus.Invest`.
5. Answer the reviewers. After the merge, Flathub makes the repository flathub/today.knowingjesus.Invest;
   each new version there: change `commit:` to the new version's commit.
6. **Verified badge (optional):** Flathub gives a code; it goes in
   https://knowingjesus.today/.well-known/org.flathub.VerifiedApps.txt
