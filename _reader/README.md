# Journal interactions

The public site works with an empty assets/reader-config.js configuration. Highlights then stay in browser storage. The shared features only appear after configuration. Local guest highlights are not automatically uploaded.

1. Create a Firebase Spark project and web app. Enable Google in Authentication, add aldesiddharth.github.io to Authorized domains and choose a support email.
2. In this directory run npm install and npx wrangler login. Run npx wrangler d1 create journal. Insert the returned database ID and Firebase project ID into wrangler.toml. ORIGIN must match the actual Pages origin, without a path. Leave ADMIN unset or use the Firebase UID of the owner.
3. Run npx wrangler d1 execute journal --remote --file=schema.sql then npx wrangler deploy.
4. In assets/reader-config.js export api as the HTTPS Worker URL and firebase as the Firebase public web configuration object. Never publish service credentials. Sign in once, copy the owner UID from Firebase Authentication into ADMIN and redeploy the Worker. Moderation controls appear beside responses on each article.
5. Test with a second account. Check the first highlight and responses in a separate browser. Verify an unrelated account cannot change other people's comments. Run node _reader/test.mjs with Node 24 for the local SQLite tests with simulated identities.

For future posts include <script type="module" src="../assets/readers.js"></script> before the closing body tag and use main or article. Folder names identify posts. Highlights use the first exact text match within a paragraph, list item, heading or quote. Editing text may detach a highlight. Comments use Google display names. Highlights send the quote without a public attribution. Guest identity is browser-specific. The database temporarily holds IP addresses for write throttling, with cleanup on subsequent traffic. Blocking stops future signed-in writes. Unblock before deleting the last comment from a blocked account, or remove the block in D1.

The initial dashboard deployment uses Firebase accounts:lookup with the public web key and checks the verified Google provider and owner email on the server. The Wrangler entry point instead verifies tokens with jose and checks ADMIN by UID. Before switching to Wrangler, set the owner UID. The Firebase web config is public by design.
