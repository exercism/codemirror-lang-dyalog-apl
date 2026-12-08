// The grammar tests check the tree. These check what the tree is for: that the
// highlighter tags the right nodes, that new lines are indented, and that
// blocks fold.

import { expect, test } from "bun:test";
import { highlightTree, tagHighlighter, tags as t } from "@lezer/highlight";
import { EditorState } from "@codemirror/state";
import { ensureSyntaxTree, foldable, getIndentation, indentUnit } from "@codemirror/language";
import { dyalogApl, dyalogAplLanguage } from "../dist/index.js";

const probe = tagHighlighter([
  { tag: t.lineComment, class: "comment" },
  { tag: t.string, class: "string" },
  { tag: t.number, class: "number" },
  { tag: t.atom, class: "atom" },
  { tag: t.definition(t.function(t.variableName)), class: "defFunction" },
  { tag: t.definition(t.variableName), class: "defVariable" },
  { tag: t.function(t.variableName), class: "call" },
  { tag: t.variableName, class: "variable" },
  { tag: t.propertyName, class: "property" },
  { tag: t.namespace, class: "namespace" },
  { tag: t.standard(t.name), class: "system" },
  { tag: t.special(t.variableName), class: "argument" },
  { tag: t.self, class: "self" },
  { tag: t.operator, class: "function" },
  { tag: t.operatorKeyword, class: "operator" },
  { tag: t.definitionOperator, class: "assign" },
  { tag: t.controlOperator, class: "branch" },
  { tag: t.controlKeyword, class: "keyword" },
  { tag: t.definitionKeyword, class: "del" },
  { tag: t.separator, class: "separator" },
]);

function classes(code: string) {
  const tree = dyalogAplLanguage.parser.parse(code);
  const found: { [text: string]: string } = {};
  highlightTree(tree, probe, (from, to, cls) => {
    found[code.slice(from, to)] = cls;
  });
  return found;
}

test("the highlighter tags each kind of token", () => {
  const code = [
    "⍝ note",
    "Mean←{(+/⍵)÷≢⍵}",
    "scores←3 ¯1.5 'ten' ⍬",
    "Fact←{⍵≤1:1 ⋄ ⍵×∇ ⍵-1}",
    "top←Mean scores,other",
    "Apply←{⍺⍺¨⍵}",
    "#.ns.item ⎕UCS 65",
    "a+.×b",
    ":If top>0 ⋄ →0 ⋄ :EndIf",
  ].join("\n");
  const found = classes(code);
  expect(found["⍝ note"]).toBe("comment");
  expect(found["Fact"]).toBe("defFunction");
  expect(found["scores"]).toBe("variable");
  expect(found["top"]).toBe("variable");
  expect(found["Mean"]).toBe("call");
  expect(found["other"]).toBe("variable");
  expect(found["3"]).toBe("number");
  expect(found["¯1.5"]).toBe("number");
  expect(found["'ten'"]).toBe("string");
  expect(found["⍬"]).toBe("atom");
  expect(found["⍵"]).toBe("argument");
  expect(found["⍺⍺"]).toBe("argument");
  expect(found["∇"]).toBe("self");
  expect(found["÷"]).toBe("function");
  expect(found["≢"]).toBe("function");
  expect(found["/"]).toBe("operator");
  expect(found["¨"]).toBe("operator");
  expect(found["."]).toBe("operator");
  expect(found["←"]).toBe("assign");
  expect(found["→"]).toBe("branch");
  expect(found["⋄"]).toBe("separator");
  expect(found["#"]).toBe("namespace");
  expect(found["item"]).toBe("property");
  expect(found["⎕UCS"]).toBe("system");
  expect(found[":If"]).toBe("keyword");
  expect(found[":EndIf"]).toBe("keyword");
});

test("a name is tagged as a definition where it is assigned", () => {
  expect(classes("total←0")["total"]).toBe("defVariable");
  expect(classes("Sum←+/")["Sum"]).toBe("defFunction");
  expect(classes("∇ r←F x;local\n∇")["local"]).toBe("defVariable");
  expect(classes("∇ r←F x\n∇")["∇"]).toBe("del");
});

function indentAt(code: string) {
  const pos = code.indexOf("‸");
  const doc = code.slice(0, pos) + code.slice(pos + 1);
  const state = EditorState.create({ doc, extensions: [dyalogApl(), indentUnit.of("    ")] });
  ensureSyntaxTree(state, doc.length, 5000);
  return getIndentation(state.update({}).state, pos);
}

test("the lines of a block are indented and its closing line is not", () => {
  expect(indentAt("Leap←{\n‸⍵}")).toBe(4);
  expect(indentAt("Leap←{\n    ⍵\n‸}")).toBe(0);
  expect(indentAt("F←{\n    G←{\n‸⍵\n    }\n}")).toBe(8);
  expect(indentAt("x←(\n‸1 2\n)")).toBe(4);
  expect(indentAt("x←[\n    1 2\n‸]")).toBe(0);
  expect(indentAt(":If x\n‸y\n:EndIf")).toBe(4);
  expect(indentAt(":If x\n    y\n‸:Else\n    z\n:EndIf")).toBe(0);
  expect(indentAt(":If x\n    y\n‸:EndIf")).toBe(0);
  expect(indentAt(":Namespace N\n‸F←{⍵}\n:EndNamespace")).toBe(4);
  expect(indentAt("∇ r←F x\n‸r←x\n∇")).toBe(4);
  expect(indentAt("∇ r←F x\n    r←x\n‸∇")).toBe(0);
});

test("dfns, brackets, control structures and ∇ functions fold", () => {
  const code = "F←{\n    ⍵\n}\nx←(\n    1\n)\n:If x\n    y\n:EndIf\n∇ r←G x\n    r←x\n∇\n";
  const state = EditorState.create({ doc: code, extensions: [dyalogApl()] });
  ensureSyntaxTree(state, code.length, 5000);
  const s = state.update({}).state;
  for (const line of [1, 4, 7, 10]) expect(foldable(s, s.doc.line(line).from, s.doc.line(line).to)).not.toBeNull();
  expect(foldable(s, s.doc.line(7).from, s.doc.line(7).to)).toEqual({ from: 29, to: 35 });
});
