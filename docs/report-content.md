# Report content

What every report must contain, ranked by how often its absence delayed a fix in a sample of 30 frontend bugs of three products. Developers ask for missing data mostly in chat threads, not in tracker comments, so the ranking comes from symptoms: "cannot reproduce" closures, reopens, and frontend ↔ backend hand-offs.

1. Network requests with request and response bodies, status codes and highlighted errors. Without bodies the team cannot tell a frontend bug from a backend one.
2. Environment identity: host, market, brand, stand, and the cookies that route to a backend or change the brand.
3. Build version of every frontend application on the page, and the backend version when the page exposes it.
4. Experiment groups and feature flags at save time.
5. User and account context: logged in or not, user id, account contract, loyalty level, order ids from the page or the URL.
6. DOM replay with timed actions. It replaces the screen video and covers vague steps and timing races.
7. Console errors and warnings with stack traces, and unhandled promise rejections.
8. Redux and MobX state at save time; stale-state bugs need it.
9. Device and browser: user agent, viewport, OS, page language, and whether the browser translated the page.
10. The full URL with query parameters and the referrer.

The fastest fix in the sample (about 4 hours) had a stack trace, the API response and the commit hashes of both sides.

## Secrets

boom does not mask secrets. The report keeps headers, cookies, query parameters, bodies, console text and typed values as the page had them; only password inputs are masked in the replay (`maskInputOptions` in `src/recorder/recorder.ts`). Reports come from test stands and test accounts, and the developer needs the real values: Copy cURL, the environment snippet and Mock mode reuse them.
