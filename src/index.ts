import { parser } from "./syntax.grammar";
import {
  LRLanguage,
  LanguageSupport,
  TreeIndentContext,
  delimitedIndent,
  foldInside,
  foldNodeProp,
  indentNodeProp,
} from "@codemirror/language";
import { EditorState } from "@codemirror/state";
import { SyntaxNode } from "@lezer/common";
import { styleTags, tags as t } from "@lezer/highlight";
import {
  glyphCompletionSource,
  keywordCompletionSource,
  localCompletionSource,
  systemNameCompletionSource,
} from "./complete";

const closingKeyword = /^\s*:(end\w*|until|else|elseif|andif|orif|case|caselist)\b/i;

// The lines of a control structure or a `∇` function are indented one unit,
// and the lines that close or divide it line up with the line that opened it.
function blockIndent(closing: RegExp) {
  return (context: TreeIndentContext) =>
    closing.test(context.textAfter) ? context.baseIndent : context.baseIndent + context.unit;
}

// Folding keeps the first line and the closing `:End…` or `∇` in view.
function foldBlock(node: SyntaxNode, state: EditorState) {
  const line = state.doc.lineAt(node.from);
  const last = node.getChild("BlockClose") ?? node.lastChild;
  const to = last && last.from > line.to ? state.doc.lineAt(last.from).from - 1 : node.to;
  return to > line.to ? { from: line.to, to } : null;
}

export const dyalogAplLanguage = LRLanguage.define({
  name: "dyalog-apl",
  parser: parser.configure({
    props: [
      indentNodeProp.add({
        Dfn: delimitedIndent({ closing: "}", align: false }),
        Parenthesized: delimitedIndent({ closing: ")", align: false }),
        Index: delimitedIndent({ closing: "]", align: false }),
        Block: blockIndent(closingKeyword),
        TradFn: blockIndent(/^\s*∇/),
      }),
      foldNodeProp.add({
        "Dfn Parenthesized Index": foldInside,
        "Block TradFn": foldBlock,
      }),
      styleTags({
        "Comment Shebang": t.lineComment,
        String: t.string,
        Number: t.number,
        Zilde: t.atom,
        Identifier: t.variableName,
        VariableDefinition: t.definition(t.variableName),
        "Locals/Identifier": t.definition(t.variableName),
        FunctionDefinition: t.definition(t.function(t.variableName)),
        FunctionName: t.function(t.variableName),
        MemberName: t.propertyName,
        Root: t.namespace,
        "SystemName Quad": t.standard(t.name),
        "Argument Operand": t.special(t.variableName),
        Self: t.self,
        PrimitiveFunction: t.operator,
        "PrimitiveOperator DotOperator": t.operatorKeyword,
        "←": t.definitionOperator,
        "→": t.controlOperator,
        "BlockOpen BlockMiddle BlockClose InKeyword Keyword": t.controlKeyword,
        "TradFn/∇": t.definitionKeyword,
        "( )": t.paren,
        "[ ]": t.squareBracket,
        "{ }": t.brace,
        "⋄ ;": t.separator,
        ": :: .": t.punctuation,
      }),
    ],
  }),
  languageData: {
    commentTokens: { line: "⍝" },
    closeBrackets: { brackets: ["(", "[", "{", "'"] },
    indentOnInput: /^\s*(?:[})\]∇]|:(?:end\w*|until|else|elseif|andif|orif|case|caselist))$/i,
  },
});

/// Dyalog APL language support, with completion for the primitives (by name
/// or by backtick key), system names, keywords, snippets and the names
/// assigned in the file.
export function dyalogApl() {
  return new LanguageSupport(dyalogAplLanguage, [
    dyalogAplLanguage.data.of({ autocomplete: localCompletionSource }),
    dyalogAplLanguage.data.of({ autocomplete: glyphCompletionSource }),
    dyalogAplLanguage.data.of({ autocomplete: systemNameCompletionSource }),
    dyalogAplLanguage.data.of({ autocomplete: keywordCompletionSource }),
  ]);
}

export { parser };
export {
  glyphCompletionSource,
  keywordCompletionSource,
  localCompletionSource,
  systemNameCompletionSource,
  glyphCompletions,
  keywordCompletions,
  snippets,
  systemNameCompletions,
} from "./complete";
