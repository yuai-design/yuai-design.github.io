// Server. Use the authenticated request's Tasks provider.
export async function renderTasks(host, secret, bundleUrl) {
  const page = await host.ssr({ path: "/tasks" }, { includeSnapshot: false });
  const envelope = await host.handoff(secret, bundleUrl, "/_yuai/bridge", {
    snapshot: page.snapshot, mode: "hydrate",
  });
  const json = JSON.stringify(envelope).replaceAll("<", "\\u003c");
  return page.html +
    `<script type="application/yuai-handoff+json">${json}</script>`;
}

// POST /_yuai/bridge after authentication and validation.
export async function bridge(host, body) {
  return host.handleBridgeBatch(body);
}
