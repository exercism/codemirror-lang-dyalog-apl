// These tests put the cursor at the `‸` in each snippet of code and ask every
// completion source the language provides what it would offer there.

import { expect, test } from "bun:test";
import { EditorState } from "@codemirror/state";
import { ensureSyntaxTree } from "@codemirror/language";
import { CompletionContext } from "@codemirror/autocomplete";
import type { Completion, CompletionResult, CompletionSource } from "@codemirror/autocomplete";
import { dyalogApl } from "../dist/index.js";

async function optionsAt(code: string, explicit = false) {
  const pos = code.indexOf("‸");
  const doc = code.slice(0, pos) + code.slice(pos + 1);
  // A new state parses for a short time and then stops, which on a busy machine
  // leaves the tree unfinished. This finishes the parse, and the empty
  // transaction hands the finished tree to the state.
  const created = EditorState.create({ doc, extensions: [dyalogApl()] });
  ensureSyntaxTree(created, doc.length, 5000);
  const state = created.update({}).state;
  const context = new CompletionContext(state, pos, explicit);
  const sources = state.languageDataAt<CompletionSource>("autocomplete", pos);
  const options: Completion[] = [];
  for (const source of sources) {
    const result = (await source(context)) as CompletionResult | null;
    if (result) options.push(...result.options);
  }
  return options;
}

async function labelsAt(code: string, explicit = false) {
  return (await optionsAt(code, explicit)).map((option) => option.label);
}

async function offers(code: string, ...names: string[]) {
  const labels = await labelsAt(code);
  for (const name of names) expect(labels).toContain(name);
}

async function withholds(code: string, ...names: string[]) {
  const labels = await labelsAt(code);
  for (const name of names) expect(labels).not.toContain(name);
}

test("a backtick and a key give the glyph on that key", async () => {
  expect((await labelsAt("`i‸"))[0]).toBe("⍳");
  expect((await labelsAt("`r‸"))[0]).toBe("⍴");
  expect((await labelsAt("`[‸"))[0]).toBe("←");
  expect((await labelsAt("x←`w‸"))[0]).toBe("⍵");
  expect((await labelsAt("``‸"))[0]).toBe("⋄");
});

test("the case of the key is important", async () => {
  expect((await labelsAt("`e‸"))[0]).toBe("∊");
  expect((await labelsAt("`E‸"))[0]).toBe("⍷");
});

test("a backtick and a name give the glyph with that name", async () => {
  expect(await labelsAt("`iota‸")).toEqual(["⍳", "⍸"]);
  expect(await labelsAt("`rho‸")).toEqual(["⍴"]);
  expect(await labelsAt("`resh‸")).toEqual(["⍴"]);
  expect(await labelsAt("`outer‸")).toEqual(["∘."]);
  await offers("`re‸", "⍴", "⌽", "⊖", "⌿", "⊤", "∇", "⍣");
});

test("a backtick alone lists every glyph", async () => {
  const labels = await labelsAt("`‸");
  expect(labels.length).toBeGreaterThan(60);
  expect(labels).toContain("⍳");
  expect(labels).toContain("⍨");
});

test("picking a glyph replaces the backtick and what follows it", async () => {
  const [option] = await optionsAt("`i‸");
  expect(option.apply).toBe("⍳");
  expect(option.detail).toBe("`i iota");
});

test("system names are offered after a quad", async () => {
  await offers("⎕U‸", "⎕UCS", "⎕USING");
  await offers("x←⎕‸", "⎕IO", "⎕A", "⎕SIGNAL");
  await withholds("⎕U‸", "dfn", ":If");
});

test("keywords and their snippets are offered where a statement starts", async () => {
  await offers(":‸", ":If", ":For", ":Namespace", ":EndIf");
  await offers("    :End‸", ":EndIf", ":EndNamespace");
  await offers("x←1 ⋄ :I‸", ":If");
  const options = await optionsAt(":If‸");
  expect(options.filter((o) => o.label == ":If").map((o) => o.detail)).toEqual([undefined, ":EndIf", ":Else :EndIf"]);
});

test("a guard's colon gets no keywords", async () => {
  expect(await labelsAt("{⍵=0:‸}")).toEqual([]);
  expect(await labelsAt("{⍵=0:I‸}")).not.toContain(":If");
});

test(":In is offered after the variable of a :For", async () => {
  expect(await labelsAt(":For item :‸")).toEqual([":In", ":InEach"]);
});

test("names assigned at the top level are offered everywhere", async () => {
  await offers("Sum←+/\ntotal←0\nx←S‸", "Sum", "total");
  await offers("x←{H‸}\nHelper←{⍵}", "Helper");
  const options = await optionsAt("Sum←+/\ntotal←0\nx←‸", true);
  expect(options.find((o) => o.label == "Sum")?.type).toBe("function");
  expect(options.find((o) => o.label == "total")?.type).toBe("variable");
});

test("a dfn's names are offered inside it, below their assignment", async () => {
  const code = "F←{\n    first←⊃⍵\n    Inner←{⍵+1}\n    f‸\n    later←2\n}";
  await offers(code, "first", "Inner", "F");
  await withholds(code, "later");
});

test("a dfn's names are not offered outside it", async () => {
  await withholds("F←{\n    inner←⊃⍵\n    inner\n}\ni‸", "inner");
  await withholds("F←{\n    G←{deep←1}\n    d‸\n}", "deep");
});

test("several names assigned at once are all offered", async () => {
  await offers("{(valid value)←⎕VFI ⍵ ⋄ v‸}", "valid", "value");
  await offers("{h r←0 100⊤⍵ ⋄ h‸}", "h", "r");
});

test("an inner name hides an outer one", async () => {
  const options = await optionsAt("F←{⍵}\nG←{\n    F←3\n    F‸\n}");
  expect(options.filter((o) => o.label == "F").map((o) => o.type)).toEqual(["variable"]);
});

test("the result, arguments and locals of a ∇ function are offered in it", async () => {
  await offers("∇ result←left Plus right;sum\n  r‸\n∇", "result", "right", "left", "sum", "Plus");
});

test("the loop variable of a :For is offered", async () => {
  await offers(":For item :In items\n    i‸\n:EndFor", "item");
});

test("the name being typed is not offered as itself", async () => {
  await withholds("tot‸←0", "tot");
  await withholds("total←0\ntot‸", "tot");
});

test("snippets are offered by name", async () => {
  await offers("d‸", "dfn");
  await offers("g‸", "guard");
  await offers("t‸", "tradfn");
});

test("nothing is offered in strings, comments and numbers", async () => {
  expect(await labelsAt("total←0\nx←'to‸'")).toEqual([]);
  expect(await labelsAt("total←0\n⍝ to‸")).toEqual([]);
  expect(await labelsAt("⍝ type `i‸")).toEqual([]);
  expect(await labelsAt("'⎕U‸'")).toEqual([]);
  expect(await labelsAt("E5←1\n1E5‸")).toEqual([]);
});

test("names in the file are not offered after a dot", async () => {
  expect(await labelsAt("total←0\nns.to‸")).toEqual([]);
});
