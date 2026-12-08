# Dyalog APL language support for CodeMirror

![NPM Version](https://img.shields.io/npm/v/@exercism/codemirror-lang-dyalog-apl)

This package gives the CodeMirror 6 editor a Lezer grammar for Dyalog APL, with highlighting, indentation, folding and autocompletion.
Exercism uses it in the in-browser editor for the Dyalog APL track.

The Exercism website needs these dependency ranges, so keep them as they are in `package.json`:

```json
"@codemirror/language": "^6.10.1",
"@lezer/highlight": "^1.2.0",
"@lezer/lr": "^1.4.0"
```

## Install

- NPM: `npm install @exercism/codemirror-lang-dyalog-apl`
- Yarn: `yarn add @exercism/codemirror-lang-dyalog-apl`
- Bun: `bun add @exercism/codemirror-lang-dyalog-apl`

## Usage

```js
import { EditorView, basicSetup } from "codemirror";
import { dyalogApl } from "@exercism/codemirror-lang-dyalog-apl";

new EditorView({
  extensions: [basicSetup, dyalogApl()],
  parent: document.body,
});
```

## What it does

- It highlights comments, strings, numbers, primitive functions, primitive operators, system names such as `⎕IO`, the arguments `⍺` and `⍵`, the names that are assigned, calls to the functions defined in the file, and the keywords of the control structures.
- It indents the lines inside multi-line dfns, brackets, control structures such as `:If` or `:Namespace`, and `∇` functions, and it folds the same blocks.
- Its autocompletion offers:
  - the glyphs. Type a backtick and then a key or a name. The keys are those of the US keyboard layout in Dyalog's own editors, so `` `i `` gives `⍳` and `` `r `` gives `⍴`. With a name, `` `iota `` and `` `rho `` give the same two glyphs. A backtick alone lists every glyph with its key and name.
  - the system names after `⎕`, each with a short description.
  - the keywords after a `:` that starts a statement, and snippets for `:If`, `:For`, `:While`, `:Repeat`, `:Select`, `:Trap`, `:Namespace` and `:Class`.
  - snippets for a dfn (`dfn`), a guard (`guard`), an error guard (`errorguard`) and a `∇` function (`tradfn`).
  - the names assigned in the file that are in scope at the cursor. Inside a dfn, it offers the names assigned above the cursor in that dfn and in the dfns around it, and every name assigned at the top level of the file.

Completion is off in comments, strings and numbers.

## How the grammar is built

APL decides what a name is when the code runs. `Count words` is a call if `Count` holds a function, and a list of two arrays if it holds an array. The grammar therefore reads an expression as a flat list of items. It decides from the code around a name whether that name holds a function:

- A name before `←` is a definition. A statement that evaluates to an array ends with an array. So if the statement ends with a dfn, a primitive or a function's name, the name before `←` holds a function and is a `FunctionDefinition`. Otherwise it is a `VariableDefinition`. `Mean←{(+/⍵)÷≢⍵}`, `Sum←+/` and `Total←Sum` all define functions.
- If code above a reference (in the same dfn or a dfn around it) assigned a function to that name, the reference is a `FunctionName`. Every other reference is an `Identifier`. A function that is used above its definition, or that comes from another file, is therefore an `Identifier`.

`src/tokens.ts` holds the tokenizer that makes these decisions, and the tracker that remembers each dfn's names.

Dfns get the fullest support, because the Dyalog APL track uses them. The control structures, namespace and class scripts and `∇` functions parse, highlight, indent and fold. The names in the header of a `∇` function are plain identifiers.

## Prerequisites

- [Bun](https://bun.sh/)

## Setup

Run `bun install` to install all dependencies.

## Developing

Run `bun run dev` to start a [Vite](https://vite.dev/) dev server (usually at http://localhost:5173/). It shows `index.html` with some sample APL code.

The grammar is in `src/syntax.grammar` and `src/tokens.ts`, the completion is in `src/complete.ts`, and the tables of glyphs, system names and keywords are in `src/glyphs.ts`.

## Building

Run `bun run prepare` to build the package into `dist`.
`bun install` also runs this script.

## Testing

Run `bun run test`. It builds the package and then runs the tests in `test/`.

- `test/cases/*.txt` hold the grammar tests, in [Lezer's test format](https://lezer.codemirror.net/docs/guide/#running-the-grammar).
- `test/completion.test.ts` checks what the completion offers at a given position.
- `test/editor.test.ts` checks highlighting, indentation and folding.

## Resources

- [CodeMirror](https://codemirror.net/docs/)
- [Lezer](https://lezer.codemirror.net/docs/guide/)
- [The Dyalog APL language reference](https://docs.dyalog.com/)

## Publishing

To publish a new version, set `version` in `package.json` and commit it.
Then push a git tag named `v` followed by that version, such as `v1.0.1` for version 1.0.1.
The publish workflow builds and tests the package, then publishes it to npm.
