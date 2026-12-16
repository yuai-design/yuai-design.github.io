// Each row names the guide component, stable URL, navigation title and page description.
export const tracks = {
  Learn: [
    ["Start", "", "Getting started", "Meet the VM and run your first component."],
    ["Connected", "connected", "A connected app", "Bind a real task provider and finish a task from Node."],
    ["Deployment", "deployment", "Where to run the VM", "Choose local execution, SSR, remote sessions or takeover."],
  ],
  "Write Interfaces": [
    ["Language", "language", "Language", "Expressions, branches, enums and keyed lists."],
    ["Composition", "components", "Components", "Properties, slots, events and ambient listeners."],
    ["Workspace", "reactivity", "Signals and stores", "Share state, navigate and test reactive updates."],
    ["Sources", "sources-and-ports", "Sources and commands", "Read, mutate and refresh typed application data."],
    ["Streams", "streams", "Streams", "Share subscriptions and accumulate incremental data."],
    ["Styling", "styling", "Styling and themes", "Scope styles and respond to target and interaction changes."],
    ["Surfaces", "surfaces", "Native surfaces", "Choose primitives, standard adapters, native bindings and packs."],
    ["Modules", "modules", "Modules", "Organize and import reusable components."],
    ["Testing", "testing", "Testing", "Replay fixtures and run declarative tests."],
  ],
  Integrate: [
    ["Integrations", "integrations", "Compatibility", "Choose a supported pairing and identify adapter work."],
    ["Providers", "providers", "Host languages", "Connect SharedTask in eight languages."],
    ["Drivers", "drivers", "Renderers", "Mount eight rendering targets and forward input."],
    ["Rendering", "rendering", "SSR and hydration", "Build HTML and resume in browser Wasm."],
    ["Remote", "remote", "Server-driven UI", "Run a server session and apply patches on a remote shell."],
    ["Hosts", "hosts", "State and handoff", "Reconnect listeners, move snapshots and verify state."],
  ],
  "Extend / Open Format": [
    ["Formats", "formats", "Bundle formats", "Understand the versioned bundle, summaries, contracts and snapshots."],
    ["Binding", "binding", "Build a source binding", "Implement an event loop and resolve host effects."],
    ["Plugin", "codegen", "Write a generator", "Generate code from Contract Spec v2 over stdin and stdout."],
    ["Target", "target", "Build a renderer", "Apply patches, preserve identity and map controls."],
    ["Manifests", "manifests", "Ports and packs", "Declare a native component, standard adapter and optional library."],
    ["Semantics", "protocols", "Semantic protocols", "Translate Yuai semantics into platform behavior."],
  ],
  Reference: [
    ["Values", "values", "Types and built-ins", "Look up value semantics, functions and collection methods."],
    ["Cli", "cli", "CLI and configuration", "Command inputs, output artifacts and project discovery."],
    ["Tooling", "tooling", "Diagnostics and LSP", "Understand E0101–E0106 and preview repairs."],
    ["Wire", "wire", "Events and patches", "Look up wire fields and delivery operations."],
    ["Wasm", "wasm", "Wasm API", "Load bytecode and drive the JavaScript VM."],
    ["Abi", "abi", "C ABI", "Initialize, inspect and release native VM resources."],
  ],
};
