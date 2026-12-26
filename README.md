# Christmas long distance

A Christmas party website for 1 to 15 friends who can't be in the same room. Decorate one tree together, cook one dinner, then open Secret Santa cards one by one.

Works on phones, tablets and computers. There is no build step, account or database to set up.

## Put it online with GitHub Pages

1. Make a new **public** repository on GitHub, for example `christmas-long-distance`.
2. Choose **Add file → Upload files**, drag in everything from this folder, and commit. `index.html` must sit at the top level, not inside another folder.
3. Open **Settings → Pages**. Under **Branch**, pick `main` and `/ (root)`, then **Save**.
4. After a minute or two your site is at `https://YOUR-USERNAME.github.io/christmas-long-distance/`.

Open that address, make a party and press **Copy invite**. The invite holds the link and code your friends need.

To try it on your own computer first, run `python3 -m http.server` in this folder and open `http://localhost:8000`.

## How friends connect

Browsers talk directly to each other (WebRTC). The free public [PeerJS](https://peerjs.com) server is used only to introduce them.

- **Keep the host's page open** while friends join. If the host drops out, another guest's page takes over, usually within about 15 seconds.
- Every guest's browser keeps its own copy of the party, so the keepsake page opens again later on the same device.
- Some school, work or mobile networks block direct connections. Switching to other Wi-Fi usually fixes it.
- Anyone with the four-letter code can come in, so share it only with friends. Photos and cards go to every guest's browser. Secret Santa names are hidden on screen, not encrypted.
- To run your own PeerJS server, set `window.PARTY_PEER_SERVER` as described at the top of `net.js`.

## Files

| File | What it is |
| --- | --- |
| `index.html` | The whole site: pages, styles, games and drawings |
| `net.js` | Connects friends to each other |
| `peerjs.min.js` | PeerJS 1.5.4 |
| `red.webp`, `cream.webp` | Paper backgrounds |
| `tree-*.webp`, `half-tree.webp` | Brushed trees |
| `pinyon-script.woff2`, `inter-tight.woff2` | Lettering |
| `icon.png`, `cover.png`, `manifest.webmanifest` | Phone icon, link preview, home screen details |

## Credits

Idea and direction by the site's owner. Code and artwork made with Claude, an AI by Anthropic.
Fonts: Pinyon Script and Inter Tight, SIL Open Font License 1.1. PeerJS: MIT License.


https://manasamkoratagere-bit.github.io/christmas-long-distance/
