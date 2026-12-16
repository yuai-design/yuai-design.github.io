import { highlightCode } from "./highlight.mjs";

// The host language controls the recipe. Syntax belongs to the individual code window.
export const languages = [
  ["ts", "TypeScript", "ts", "typescript",
    'const next = await host.handleEvent(first.snapshot, {\n  type: "user_event", node_id: buttonId, event: "click",\n});',
    'const { snapshot } = await host.ssr({ path: "/tasks" });'],
  ["rust", "Rust", "rs", "rust",
    'let batch = host.send_user_event(button_id, "click", Value::Null);',
    'let snapshot = host.snapshot()?;'],
  ["swift", "Swift", "swift", "swift",
    'host.sendUserEvent(nodeId: buttonID, event: "click")',
    'let snapshot = host.snapshot()'],
  ["crystal", "Crystal", "cr", "crystal",
    'resolve.call(driver.click(button_id))\ndriver.sync!',
    'snapshot = vm.snapshot'],
  ["jvm", "JVM / Kotlin", "kt", "kotlin",
    'host.sendUserEvent(buttonId, "click", null)',
    'val snapshot = host.saveSnapshot()'],
  ["go", "Go", "go", "go",
    'if err := host.SendUserEvent(buttonID, "click", nil); err != nil {\n    return err\n}',
    'snapshot, err := host.Snapshot()\nif err != nil { return err }'],
  ["python", "Python", "py", "python",
    'host.send_user_event(button_id, "click")',
    'snapshot = host.snapshot()'],
  ["dotnet", ".NET / C#", "cs", "csharp",
    'host.SendUserEvent(buttonId, "click");',
    'byte[] snapshot = host.SaveSnapshot();'],
].map(([id, label, ext, syntax, event, snapshot]) => ({
  id, label, ext, syntax, event, snapshot,
  generate: `yuai spec SharedTask.ybc | yuai-codegen-${id}${id === "jvm" ? " --lang kotlin" : ""} > Contracts.${ext}`,
}));

export async function exampleTokens() {
  const tokens = {};
  for (const language of languages) {
    for (const group of ["event", "snapshot", "generate"]) {
      const name = group + "-" + language.id;
      const lang = group === "generate" ? "bash" : language.syntax;
      tokens[`CodeSamples.tokens(${JSON.stringify({ name })})`] = await highlightCode(language[group], lang);
    }
  }
  return tokens;
}

export function expandExamples(source, recipes) {
  return source.replace(/<LanguageSamples group="(\w+)" \/>/g, (_, group) => {
    const panels = languages.map(({ id, label, syntax, ext }) => {
      const provider = group === "provider";
      const shell = group === "generate";
      const body = provider ? recipes[id] :
        `<CodeWindow filename="${shell ? "Terminal" : group + "." + ext}" sample="${group}-${id}" syntax="${shell ? "shell" : syntax}" />`;
      if (!body) throw Error("Missing recipe " + id);
      return `<Column data-example="${id}" data-label="${label}"${provider ? ` id="${id}"` : ""}>
        <Heading>"${label}"</Heading>
        ${body}
      </Column>`;
    });
    return `<Column data-examples="${group}">${panels.join("\n")}</Column>`;
  });
}
