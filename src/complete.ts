import {
  Completion,
  CompletionContext,
  CompletionResult,
  CompletionSource,
  snippetCompletion as snip,
} from "@codemirror/autocomplete";
import { syntaxTree } from "@codemirror/language";
import { EditorState } from "@codemirror/state";
import { SyntaxNode } from "@lezer/common";
import { Glyph, glyphs, keywords, systemNames } from "./glyphs";

const noCompletion = new Set(["Comment", "Shebang", "String", "Number"]);

function inCode(context: CompletionContext) {
  return !noCompletion.has(syntaxTree(context.state).resolveInner(context.pos, -1).name);
}

const glyphTypes = { function: "function", operator: "keyword", syntax: "constant" };

function glyphCompletion([glyph, key, names, description]: Glyph, kind: Glyph[4]): Completion {
  const name = names.split(" ")[0];
  return {
    label: glyph,
    detail: (key ? "`" + key + " " : "") + name,
    info: description,
    apply: glyph,
    type: glyphTypes[kind],
  };
}

/// The glyphs that most keyboards can't type, in the order the completion
/// lists them.
export const glyphCompletions: readonly Completion[] = glyphs.map((glyph) => glyphCompletion(glyph, glyph[4]));

/// Types a glyph from a backtick followed by its key or its name. The keys
/// are those of Dyalog's own editors, so `` `i `` gives `⍳` and `` `r `` gives
/// `⍴`. A name works as well: `` `iota `` and `` `rho `` give the same two
/// glyphs. A backtick alone lists every glyph.
export const glyphCompletionSource: CompletionSource = (context) => {
  const typed = context.matchBefore(/`(?:`|[^\s`]*)$/);
  if (!typed || !inCode(context)) return null;
  const query = typed.text.slice(1);
  const lower = query.toLowerCase();
  const byKey: Completion[] = [];
  const byName: Completion[] = [];
  glyphs.forEach(([, key, names], i) => {
    if (!query) byName.push(glyphCompletions[i]);
    else if (key == query) byKey.push(glyphCompletions[i]);
    else if (names.split(" ").some((name) => name.startsWith(lower))) byName.push(glyphCompletions[i]);
  });
  // The lists are already in the order to show them, and the typed text
  // doesn't appear in the labels, so the editor mustn't filter or sort them.
  return { from: typed.from, options: [...byKey, ...byName], filter: false };
};

/// The system names, such as `⎕IO` and `⎕UCS`.
export const systemNameCompletions: readonly Completion[] = systemNames.map(([label, detail, isFunction]) => ({
  label,
  detail,
  type: isFunction ? "function" : "variable",
}));

/// Completes a system name after `⎕`.
export const systemNameCompletionSource: CompletionSource = (context) => {
  const typed = context.matchBefore(/⎕[A-Za-z]*$/);
  if (!typed || !inCode(context)) return null;
  return { from: typed.from, options: systemNameCompletions, validFor: /^⎕[A-Za-z]*$/ };
};

/// Snippets for a dfn and its guards, and for the control structures.
export const snippets: readonly Completion[] = [
  snip("${Name}←{\n\t${}\n}", { label: "dfn", detail: "Name←{ … }", type: "keyword" }),
  snip("${condition}:${result}", { label: "guard", detail: "condition:result", type: "keyword" }),
  snip("${0}::${result}", { label: "errorguard", detail: "0::result", type: "keyword" }),
  snip("∇ ${result}←${Name} ${argument}\n\t${}\n∇", { label: "tradfn", detail: "∇ result←Name argument", type: "keyword" }),
];

const blockSnippets: readonly Completion[] = [
  snip(":If ${condition}\n\t${}\n:EndIf", { label: ":If", detail: ":EndIf", type: "keyword" }),
  snip(":If ${condition}\n\t${}\n:Else\n\t${}\n:EndIf", { label: ":If", detail: ":Else :EndIf", type: "keyword" }),
  snip(":For ${item} :In ${items}\n\t${}\n:EndFor", { label: ":For", detail: ":In :EndFor", type: "keyword" }),
  snip(":While ${condition}\n\t${}\n:EndWhile", { label: ":While", detail: ":EndWhile", type: "keyword" }),
  snip(":Repeat\n\t${}\n:Until ${condition}", { label: ":Repeat", detail: ":Until", type: "keyword" }),
  snip(":Select ${value}\n:Case ${first}\n\t${}\n:Else\n\t${}\n:EndSelect", {
    label: ":Select",
    detail: ":Case :Else :EndSelect",
    type: "keyword",
  }),
  snip(":Trap ${0}\n\t${}\n:Else\n\t${}\n:EndTrap", { label: ":Trap", detail: ":Else :EndTrap", type: "keyword" }),
  snip(":Namespace ${Name}\n\t${}\n:EndNamespace", { label: ":Namespace", detail: ":EndNamespace", type: "keyword" }),
  snip(":Class ${Name}\n\t${}\n:EndClass", { label: ":Class", detail: ":EndClass", type: "keyword" }),
];

/// The keywords of the control structures and of namespace and class
/// scripts, followed by a snippet for each structure.
export const keywordCompletions: readonly Completion[] = [
  ...keywords.map((label): Completion => ({ label, type: "keyword" })),
  ...blockSnippets,
];

/// Completes a keyword such as `:If`. Keywords start a statement, so a `:`
/// after other code is a guard and gets no keywords, apart from `:In` after
/// the variable of a `:For`.
export const keywordCompletionSource: CompletionSource = (context) => {
  const typed = context.matchBefore(/:[A-Za-z]*$/);
  if (!typed || !inCode(context)) return null;
  const line = context.state.doc.lineAt(typed.from);
  const before = line.text.slice(0, typed.from - line.from);
  if (/^\s*:for\s+\S+\s*$/i.test(before))
    return { from: typed.from, options: [{ label: ":In", type: "keyword" }, { label: ":InEach", type: "keyword" }] };
  if (!/(^|⋄)\s*$/.test(before)) return null;
  return { from: typed.from, options: keywordCompletions, validFor: /^:[A-Za-z]*$/ };
};

const namePattern = /[A-Za-z_∆⍙À-ÖØ-öø-ÿⒶ-Ⓩ][A-Za-z_∆⍙À-ÖØ-öø-ÿⒶ-Ⓩ0-9]*$/;
const nameValidFor = /^[A-Za-z_∆⍙À-ÖØ-öø-ÿⒶ-Ⓩ0-9]*$/;

function closed(node: SyntaxNode) {
  return node.lastChild?.name == "}";
}

// Collects the names that code at `pos` can use. A dfn sees the names assigned
// above the cursor in itself and in the dfns around it, and every name
// assigned at the top level of the file. A name assigned in an inner dfn hides
// one from further out.
function namesInScope(state: EditorState, pos: number) {
  const found = new Map<string, { completion: Completion; depth: number }>();
  let depth = 0;
  const add = (node: { from: number; to: number }, type: string) => {
    if (node.from <= pos && node.to >= pos) return;
    if (depth > 0 && node.from > pos) return;
    const label = state.sliceDoc(node.from, node.to);
    const known = found.get(label);
    if (!known || known.depth <= depth) found.set(label, { completion: { label, type }, depth });
  };
  syntaxTree(state).iterate({
    enter(node) {
      if (node.name == "Dfn") {
        const inside = node.from < pos && (closed(node.node) ? pos < node.to : pos <= node.to);
        if (!inside) return false;
        depth++;
      } else if (node.name == "FunctionDefinition") add(node, "function");
      else if (node.name == "VariableDefinition") add(node, "variable");
      else if (node.name == "Identifier" && node.node.parent?.name == "Locals") add(node, "variable");
      else if (node.name == "TradFn" && node.from < pos && node.to >= pos) {
        // The header of a `∇` function names its result and its arguments.
        const headerEnd = state.doc.lineAt(node.from).to;
        for (let child = node.node.firstChild; child && child.from < headerEnd; child = child.nextSibling)
          if (child.name == "Identifier") add(child, "variable");
      }
      return undefined;
    },
    leave(node) {
      if (node.name == "Dfn") depth--;
    },
  });
  return Array.from(found.values(), ({ completion }) => completion);
}

/// Completes the names assigned in the file that are in scope at the cursor,
/// and the snippets.
export function localCompletionSource(context: CompletionContext): CompletionResult | null {
  if (!inCode(context)) return null;
  const word = context.matchBefore(namePattern);
  if (!word && !context.explicit) return null;
  const from = word ? word.from : context.pos;
  // A name after `ns.` or `⎕` belongs to the namespace or to the system, and
  // one after a backtick is the name of a glyph.
  if (/[.⎕`:]/.test(context.state.sliceDoc(from - 1, from))) return null;
  return { from, options: [...namesInScope(context.state, context.pos), ...snippets], validFor: nameValidFor };
}
