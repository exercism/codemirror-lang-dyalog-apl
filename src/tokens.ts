import { ContextTracker, ExternalTokenizer, InputStream } from "@lezer/lr";
import {
  Identifier,
  VariableDefinition,
  FunctionDefinition,
  FunctionName,
  MemberName,
  memberDot,
  DotOperator,
  Self,
  DelOpen,
  DelClose,
  BlockOpen,
  BlockMiddle,
  BlockClose,
  InKeyword,
  Keyword,
  Shebang,
  DfnOpen,
  Dfn,
} from "./syntax.grammar.terms";

const enum Ch {
  Tab = 9,
  Newline = 10,
  Return = 13,
  Space = 32,
  Bang = 33,
  Hash = 35,
  Quote = 39,
  ParenOpen = 40,
  ParenClose = 41,
  Dot = 46,
  Colon = 58,
  BracketOpen = 91,
  BracketClose = 93,
  Underscore = 95,
  BraceOpen = 123,
  BraceClose = 125,
  Nbsp = 160,
  Assign = 0x2190, // ←
  Del = 0x2207, // ∇
  Diamond = 0x22c4, // ⋄
  Lamp = 0x235d, // ⍝
  Alpha = 0x237a, // ⍺
  Omega = 0x2375, // ⍵
  Quad = 0x2395, // ⎕
}

function isDigit(ch: number) {
  return ch >= 48 && ch <= 57;
}

// Dyalog lets a name hold letters, `_`, `∆`, `⍙`, the accented Latin-1
// letters, the underscored letters Ⓐ to Ⓩ and, after the first character,
// digits.
function isNameStart(ch: number) {
  return (
    (ch >= 65 && ch <= 90) ||
    (ch >= 97 && ch <= 122) ||
    ch == Ch.Underscore ||
    ch == 0x2206 ||
    ch == 0x2359 ||
    (ch >= 0xc0 && ch <= 0xff && ch != 0xd7 && ch != 0xf7) ||
    (ch >= 0x24b6 && ch <= 0x24cf)
  );
}

function isNameChar(ch: number) {
  return isNameStart(ch) || isDigit(ch);
}

function isSpace(ch: number) {
  return ch == Ch.Space || ch == Ch.Tab || ch == Ch.Nbsp;
}

const functionGlyphs = new Set(
  Array.from("+-×÷*⍟⌹○!?|⌈⌊⊥⊤⊣⊢=≠≤<>≥≡≢∨∧⍲⍱↑↓⊂⊃⊆⌷⍋⍒⍳⍸∊⍷∪∩~,⍪⍴⌽⊖⍉⍎⍕/\\⌿⍀¨⍨⍣∘⍤⍥@⌸⌺⍠⌶&⍛.", (glyph) =>
    glyph.charCodeAt(0),
  ),
);

/// The names assigned so far in one dfn, or at the top level of the file.
/// Each name maps to whether it holds a function.
class Scope {
  constructor(
    readonly parent: Scope | null,
    readonly names: ReadonlyMap<string, boolean>,
    readonly hash: number,
  ) {}

  isFunction(name: string): boolean {
    for (let scope: Scope | null = this; scope; scope = scope.parent) {
      const found = scope.names.get(name);
      if (found !== undefined) return found;
    }
    return false;
  }

  define(name: string, isFunction: boolean) {
    if (this.names.get(name) === isFunction) return this;
    const names = new Map(this.names);
    names.set(name, isFunction);
    let hash = this.hash;
    for (let i = 0; i < name.length; i++) hash = (Math.imul(hash, 31) + name.charCodeAt(i)) | 0;
    return new Scope(this.parent, names, (Math.imul(hash, 31) + (isFunction ? 1 : 2)) | 0);
  }
}

function nameAt(input: InputStream, offset = 0) {
  let name = "";
  for (let ch = input.peek(offset); isNameChar(ch); ch = input.peek(++offset)) name += String.fromCharCode(ch);
  return name;
}

// APL decides whether a name is a function when the code runs, so the syntax
// alone can't tell `Count words` (a call) from `count words` (two arrays).
// The tracker remembers which names the code above has assigned a function
// to, and the tokenizer below uses that to tell calls from other names.
export const trackScope = new ContextTracker<Scope>({
  start: new Scope(null, new Map(), 0),
  shift(context, term, _stack, input) {
    if (term == DfnOpen) return new Scope(context, new Map(), Math.imul(context.hash, 31) + 7);
    if (term == FunctionDefinition || term == VariableDefinition)
      return context.define(nameAt(input), term == FunctionDefinition);
    return context;
  },
  reduce(context, term) {
    return term == Dfn && context.parent ? context.parent : context;
  },
  hash: (context) => context.hash,
});

// Looks past a name for the `←` that would make it the target of an
// assignment. `a←`, `a b←` and `(a b)←` all assign to `a`. Returns the offset
// after the arrow, 0 if there is no arrow, and whether other names came
// between the name and the arrow.
function assignmentAfter(input: InputStream, offset: number) {
  let strand = false;
  for (;;) {
    const ch = input.peek(offset);
    if (ch == Ch.Assign) return { after: offset + 1, strand };
    if (isSpace(ch)) offset++;
    else if (ch == Ch.ParenClose || isNameChar(ch)) {
      strand = true;
      offset++;
    } else return { after: 0, strand };
  }
}

// Reads the rest of the statement after a `←` and reports whether it gives a
// function. An expression that gives an array has to end with an array, so
// one that ends with a dfn, a primitive or a function's name gives a function,
// as `Mean←{(+/⍵)÷≢⍵}`, `Sum←+/` and `Total←Sum` do.
function assignsFunction(input: InputStream, offset: number, scope: Scope) {
  const closers: number[] = [];
  let last = false;
  for (;;) {
    const ch = input.peek(offset);
    if (ch < 0) break;
    if (ch == Ch.Lamp) {
      if (closers.length == 0) break;
      while (input.peek(offset) >= 0 && input.peek(offset) != Ch.Newline) offset++;
      continue;
    }
    if (closers.length == 0) {
      if (ch == Ch.Newline || ch == Ch.Return || ch == Ch.Diamond || ch == Ch.Colon) break;
      if (ch == Ch.ParenClose || ch == Ch.BracketClose || ch == Ch.BraceClose) break;
    }
    offset++;
    if (ch == Ch.Quote) {
      for (let next = input.peek(offset); next >= 0 && next != Ch.Newline; next = input.peek(offset)) {
        offset++;
        if (next == Ch.Quote) break;
      }
      last = false;
    } else if (ch == Ch.ParenOpen || ch == Ch.BracketOpen || ch == Ch.BraceOpen) {
      closers.push(ch);
    } else if (ch == Ch.ParenClose || ch == Ch.BracketClose || ch == Ch.BraceClose) {
      const open = closers.pop();
      // A parenthesised expression gives whatever its own last item gives.
      if (open == Ch.BraceOpen) last = true;
      else if (open == Ch.BracketOpen) last = false;
    } else if (isNameStart(ch)) {
      const name = String.fromCharCode(ch) + nameAt(input, offset);
      offset += name.length - 1;
      last = input.peek(offset) != Ch.Dot && scope.isFunction(name);
    } else if (ch == Ch.Alpha || ch == Ch.Omega) {
      last = input.peek(offset) == ch;
      if (last) offset++;
    } else if (ch == Ch.Del) {
      last = true;
    } else if (ch == Ch.Assign || ch == Ch.Newline || ch == Ch.Return || ch == Ch.Diamond || isSpace(ch)) {
      // These leave the last item as it was.
    } else {
      last = functionGlyphs.has(ch);
    }
  }
  return last;
}

const blockOpeners = new Set([
  "class", "disposable", "for", "hold", "if", "interface", "namespace", "property", "repeat",
  "section", "select", "trap", "while", "with",
]);
const blockMiddles = new Set(["andif", "case", "caselist", "else", "elseif", "orif"]);
const blockClosers = new Set([
  "end", "endclass", "enddisposable", "endfor", "endhold", "endif", "endinterface", "endnamespace",
  "endproperty", "endrepeat", "endsection", "endselect", "endtrap", "endwhile", "endwith", "until",
]);
const otherKeywords = new Set([
  "access", "attribute", "continue", "field", "goto", "implements", "include", "leave", "require",
  "return", "signature", "using",
]);

function keywordAt(input: InputStream, offset: number) {
  let word = "";
  for (let ch = input.peek(offset); (ch >= 65 && ch <= 90) || (ch >= 97 && ch <= 122); ch = input.peek(++offset))
    word += String.fromCharCode(ch);
  return word.toLowerCase();
}

function onlySpaceBefore(input: InputStream) {
  for (let offset = -1; ; offset--) {
    const ch = input.peek(offset);
    if (ch < 0 || ch == Ch.Newline || ch == Ch.Return) return true;
    if (!isSpace(ch)) return false;
  }
}

export const nameTokens = new ExternalTokenizer(
  (input, stack) => {
    const { next } = input;

    if (isNameStart(next)) {
      const before = input.peek(-1);
      const name = nameAt(input);
      const scope = stack.context as Scope;
      let term = Identifier;
      if (before == Ch.Dot && (isNameChar(input.peek(-2)) || input.peek(-2) == Ch.Hash)) {
        term = MemberName;
      } else {
        const { after, strand } = assignmentAfter(input, name.length);
        const known = scope.isFunction(name);
        if (after && !strand) term = assignsFunction(input, after, scope) ? FunctionDefinition : VariableDefinition;
        else if (after && !known) term = VariableDefinition;
        else if (known) term = FunctionName;
        else if (isLoopVariable(input, name.length)) term = VariableDefinition;
      }
      input.acceptToken(term, name.length);
      return;
    }

    if (next == Ch.Dot) {
      if (isDigit(input.peek(1))) return;
      const before = input.peek(-1);
      const after = input.peek(1);
      const member = (isNameChar(before) || before == Ch.Hash) && (isNameStart(after) || after == Ch.Quad);
      input.acceptToken(member ? memberDot : DotOperator, 1);
      return;
    }

    if (next == Ch.Del) {
      if (input.peek(1) == Ch.Del) return input.acceptToken(Self, 2);
      if (onlySpaceBefore(input)) {
        if (stack.canShift(DelClose)) return input.acceptToken(DelClose, 1);
        if (stack.canShift(DelOpen)) return input.acceptToken(DelOpen, 1);
      }
      return input.acceptToken(Self, 1);
    }

    if (next == Ch.Colon) {
      const word = keywordAt(input, 1);
      if (!word) return;
      const term =
        word == "in" || word == "ineach"
          ? InKeyword
          : blockOpeners.has(word)
            ? BlockOpen
            : blockMiddles.has(word)
              ? BlockMiddle
              : blockClosers.has(word)
                ? BlockClose
                : otherKeywords.has(word)
                  ? Keyword
                  : -1;
      if (term >= 0 && stack.canShift(term)) input.acceptToken(term, word.length + 1);
      return;
    }

    if (next == Ch.Hash && input.pos == 0 && input.peek(1) == Ch.Bang) {
      let offset = 2;
      for (let ch = input.peek(offset); ch >= 0 && ch != Ch.Newline && ch != Ch.Return; ch = input.peek(offset))
        offset++;
      input.acceptToken(Shebang, offset);
    }
  },
  { contextual: true },
);

// The name between `:For` and `:In` is the loop's variable.
function isLoopVariable(input: InputStream, offset: number) {
  while (isSpace(input.peek(offset))) offset++;
  if (input.peek(offset) != Ch.Colon) return false;
  const word = keywordAt(input, offset + 1);
  return word == "in" || word == "ineach";
}
