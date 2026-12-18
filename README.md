# Yuai website and guide

Run `./build.sh` with Node.js, Cargo, wasm-pack and the wasm32-unknown-unknown Rust target available. Clone these repositories as siblings of this checkout.

- [yuai](https://github.com/yuai-design/yuai) supplies the compiler and VM. Set YUAI_CORE to use another checkout.
- [yuai-target-web](https://github.com/yuai-design/yuai-target-web) supplies the browser driver. Set YUAI_TARGET_WEB to override the location.
- [yuai-target-swiftui](https://github.com/yuai-design/yuai-target-swiftui) and [yuai-target-compose](https://github.com/yuai-design/yuai-target-compose) supply the Issue sample’s iOS, Android and Material 3 manifests.
- [yuai-target-ratatui](https://github.com/yuai-design/yuai-target-ratatui) supplies the terminal manifest. The Playground uses the web, iOS, terminal and Three.js definitions to resolve target imports.
- [yuai-pack-threejs](https://github.com/yuai-design/yuai-pack-threejs) supplies the Visitors scene controls.
- [yuai-target-gtk4](https://github.com/yuai-design/yuai-target-gtk4) supplies the GTK4 port and Adwaita pack used by the Banner tests.
- [yuai-target-garnet](https://github.com/yuai-design/yuai-target-garnet) supplies the actual chart contract. The sample configuration resolves its sibling path relative to samples/Chart.

Use dot paths for namespaces and imports, such as `<generic.Column::shell>` and `use generic.{Column, Text}`. Reserve `::` for styles. Each module must import or qualify portable and target-specific components.

Edit the homepage in site/ and chapters in guide/. Register each chapter once in chapters.mjs. Its group, position, title, URL and description determine the generated sidebar, heading, previous and next links, and metadata. Keep published slugs stable. The build stages one chapter with the shared reader and code window. Only the homepage hydrates.

Each application lives in samples/Name/Name.yuai because file compilation reads the whole entry directory. Put fixtures beside their project and register displayed samples in build.mjs. Host snippets live in samples/bindings. The build enables internal-tools and builds yuai-internal alongside the public CLI for tokenization and manifest export. It uses the Yuai tokenizer for .yuai files and Tree-sitter queries for supported host languages. Keep the --liftoff-only flag when running build.mjs.

Use `<LanguageSamples group="provider" />` for a host recipe. The other groups are `event`, `snapshot` and `generate`. Keep language IDs stable in languages.mjs, guide/recipes and links to the provider chapters. The build emits every example and both chapter menus as static HTML. The mobile menu uses native details. docs.js syncs every example with the host selector in the docs sidebar and mobile drawer and saves the choice under `yuai.docs.language`. CodeWindow exposes data-syntax and data-sample independently of the selected host.

The homepage embeds the tested Tasks, Visitors, Brew and Aloha bytecode. The standalone editor compiles the same source from `playground/demos.json`. Both use `playground/runtime.mjs`. The task list and wall live in memory for the current demo. The Brew switcher changes the target of a single VM and the terminal and phone skins use that VM’s interactive HTML controls. They are browser previews, not native Ratatui or SwiftUI builds.

Visitors projects public-domain Natural Earth land polygons onto a draggable sphere. Each visitor gets a random emoji (clickable on your own pin to change it), the three city pins are included alongside this session and connected peers in the presence count, and approximate IP geolocation (`get.geojs.io` with fallback to `ipwho.is`, cached in `sessionStorage`) places the viewer on the globe when online. The page uses a same-origin BroadcastChannel. For cross-browser sessions, install a signaling adapter as `window.yuaiVisitorRTC` before mounting. Its `connect({ id, signal, onChannel })` negotiates peers, passes each RTCDataChannel to `onChannel(channel)` and tears down signaling and peer connections when the AbortSignal fires. Use an authenticated signaling service appropriate to your deployment. The wire messages are JSON objects with an ephemeral `id` and a `type` of `hello`, `here`, `wave` or `bye`. The static deployment needs no server for local tabs.

The build regenerates the checked-in static output and validates the sample projects, manifest exports, pack activation, event fixtures, codegen example, task adapter, navigation, internal references and homepage Wasm restore. Run `node verify.mjs` after building to check the generated site again. Each project is checked, rendered and compiled. The verifier compares test results from source and bytecode, including projects with no tests. Host-language builds and device testing are separate from static site generation.
