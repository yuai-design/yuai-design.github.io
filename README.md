# Yuai website and guide

Run `./build.sh` with Node.js, Cargo, wasm-pack and the wasm32-unknown-unknown Rust target available. Clone these repositories as siblings of this checkout.

- [yuai](https://github.com/yuai-design/yuai) supplies the compiler and VM. Set YUAI_CORE to use another checkout.
- [yuai-target-web](https://github.com/yuai-design/yuai-target-web) supplies the browser driver. Set YUAI_TARGET_WEB to override the location.
- [yuai-target-gtk4](https://github.com/yuai-design/yuai-target-gtk4) supplies the GTK4 port and Adwaita pack used by the Banner tests.
- [yuai-target-garnet](https://github.com/yuai-design/yuai-target-garnet) supplies the actual chart contract. The sample configuration resolves its sibling path relative to samples/Chart.

Edit the homepage in site/ and chapters in guide/. Register each chapter once in chapters.mjs. Its group, position, title, URL and description determine the generated sidebar, heading, previous and next links, and metadata. Keep published slugs stable. The build stages one chapter with the shared reader and code window. Only the homepage hydrates.

Each application lives in samples/Name/Name.yuai because file compilation reads the whole entry directory. Put fixtures beside their project and register displayed samples in build.mjs. Host snippets live in samples/bindings. They are rendered as plain code. The Yuai tokenizer supports Yuai and shell syntax.

Use `<LanguageSamples group="provider" />` for a host recipe. The other groups are `event`, `snapshot` and `generate`. Keep language IDs stable in languages.mjs, guide/recipes and links to the provider chapters. The build emits every example and both chapter menus as static HTML. The mobile menu uses native details. docs.js syncs every example with one host selector in the shared docs header and saves the choice under `yuai.docs.language`. CodeWindow exposes data-syntax and data-sample independently of the selected host.

The build regenerates the checked-in static output and validates the sample projects, manifest exports, pack activation, event fixtures, codegen example, task adapter, navigation, internal references and homepage Wasm restore. A zero-test project still gets checked and rendered. Host-language builds and device testing are separate from static site generation.
