/**
 * Safe arithmetic expression evaluator (security fix, 2026-12-18).
 *
 * Replaces the scientific calculator's old `new Function()` evaluation,
 * which executed arbitrary JavaScript from the expression string (a
 * crafted expression restored from a backup could run code in the
 * Web OS page when the calculator merely previewed it). This module
 * interprets ONLY:
 *   - numeric literals (decimal, optional exponent)
 *   - the constants supplied by the caller (pi, e, Ans, …)
 *   - the functions supplied by the caller (sin, sqrt, logb, …),
 *     called with comma-separated numeric arguments
 *   - + - * / % ^ (power, right-associative), unary +/-, parentheses
 *
 * Everything else — property access, strings, statements, unknown
 * identifiers, bracket indexing — is rejected. Input length, token
 * count, nesting depth and argument count are capped so a hostile
 * expression cannot burn CPU or blow the stack.
 */

export interface SafeMathEnv {
  functions: Record<string, (...args: number[]) => number>;
  constants: Record<string, number>;
}

const MAX_EXPR_LENGTH = 200;
const MAX_TOKENS = 100;
const MAX_DEPTH = 32;
const MAX_ARGS = 16;

type Token =
  | { kind: "num"; value: number }
  | { kind: "ident"; name: string }
  | { kind: "op"; op: string };

function tokenize(expr: string): Token[] {
  const tokens: Token[] = [];
  let i = 0;
  const push = (tok: Token) => {
    tokens.push(tok);
    if (tokens.length > MAX_TOKENS) throw new Error("safeMath: too many tokens");
  };
  while (i < expr.length) {
    const ch = expr[i];
    if (ch === " " || ch === "\t" || ch === "\n" || ch === "\r") {
      i++;
      continue;
    }
    if (ch >= "0" && ch <= "9") {
      const m = /^\d+(?:\.\d*)?(?:[eE][+-]?\d+)?/.exec(expr.slice(i));
      if (!m) throw new Error("safeMath: bad number");
      const value = Number(m[0]);
      if (!Number.isFinite(value)) throw new Error("safeMath: bad number");
      push({ kind: "num", value });
      i += m[0].length;
      continue;
    }
    if (ch === ".") {
      const m = /^\.\d+(?:[eE][+-]?\d+)?/.exec(expr.slice(i));
      if (!m) throw new Error("safeMath: bad number");
      push({ kind: "num", value: Number(m[0]) });
      i += m[0].length;
      continue;
    }
    if (/[A-Za-z]/.test(ch)) {
      const m = /^[A-Za-z][A-Za-z0-9]*/.exec(expr.slice(i));
      if (!m) throw new Error("safeMath: bad identifier");
      push({ kind: "ident", name: m[0] });
      i += m[0].length;
      continue;
    }
    if ("+-*/%^(),".includes(ch)) {
      push({ kind: "op", op: ch });
      i++;
      continue;
    }
    // Quotes, brackets, semicolons, property dots after identifiers,
    // and every other character are refused outright.
    throw new Error(`safeMath: unexpected character ${JSON.stringify(ch)}`);
  }
  return tokens;
}

/** Evaluate `expr` against the caller's functions/constants. Throws on any invalid input. */
export function evaluateMath(expr: string, env: SafeMathEnv): number {
  if (typeof expr !== "string" || expr.length === 0 || expr.length > MAX_EXPR_LENGTH) {
    throw new Error("safeMath: expression length out of range");
  }
  const tokens = tokenize(expr);
  if (tokens.length === 0) throw new Error("safeMath: empty expression");
  let pos = 0;
  let depth = 0;

  const peek = (): Token | undefined => tokens[pos];
  const next = (): Token | undefined => tokens[pos++];

  function enter(): void {
    depth++;
    if (depth > MAX_DEPTH) throw new Error("safeMath: nesting too deep");
  }
  function leave(): void {
    depth--;
  }

  function parseExpr(): number {
    let v = parseTerm();
    for (;;) {
      const tok = peek();
      if (tok?.kind === "op" && (tok.op === "+" || tok.op === "-")) {
        next();
        const rhs = parseTerm();
        v = tok.op === "+" ? v + rhs : v - rhs;
      } else {
        return v;
      }
    }
  }

  function parseTerm(): number {
    let v = parseFactor();
    for (;;) {
      const tok = peek();
      if (tok?.kind === "op" && (tok.op === "*" || tok.op === "/" || tok.op === "%")) {
        next();
        const rhs = parseFactor();
        v = tok.op === "*" ? v * rhs : tok.op === "/" ? v / rhs : v % rhs;
      } else {
        return v;
      }
    }
  }

  function parseFactor(): number {
    const base = parseUnary();
    const tok = peek();
    if (tok?.kind === "op" && tok.op === "^") {
      next();
      enter();
      const exponent = parseFactor(); // right-associative, like **
      leave();
      return Math.pow(base, exponent);
    }
    return base;
  }

  function parseUnary(): number {
    const tok = peek();
    if (tok?.kind === "op" && (tok.op === "-" || tok.op === "+")) {
      next();
      enter();
      const v = parseUnary();
      leave();
      return tok.op === "-" ? -v : v;
    }
    return parsePrimary();
  }

  function parsePrimary(): number {
    const tok = next();
    if (!tok) throw new Error("safeMath: unexpected end of expression");
    if (tok.kind === "num") return tok.value;
    if (tok.kind === "op" && tok.op === "(") {
      enter();
      const v = parseExpr();
      leave();
      const close = next();
      if (close?.kind !== "op" || close.op !== ")") {
        throw new Error("safeMath: missing closing parenthesis");
      }
      return v;
    }
    if (tok.kind === "ident") {
      const open = peek();
      if (open?.kind === "op" && open.op === "(") {
        const fn = env.functions[tok.name];
        if (typeof fn !== "function") {
          throw new Error(`safeMath: unknown function ${tok.name}`);
        }
        next(); // consume "("
        enter();
        const args: number[] = [];
        const first = peek();
        if (!(first?.kind === "op" && first.op === ")")) {
          for (;;) {
            args.push(parseExpr());
            if (args.length > MAX_ARGS) throw new Error("safeMath: too many arguments");
            const sep = peek();
            if (sep?.kind === "op" && sep.op === ",") {
              next();
              continue;
            }
            break;
          }
        }
        const close = next();
        leave();
        if (close?.kind !== "op" || close.op !== ")") {
          throw new Error("safeMath: missing closing parenthesis");
        }
        return fn(...args);
      }
      if (Object.prototype.hasOwnProperty.call(env.constants, tok.name)) {
        return env.constants[tok.name];
      }
      throw new Error(`safeMath: unknown identifier ${tok.name}`);
    }
    throw new Error("safeMath: unexpected token");
  }

  const value = parseExpr();
  if (pos !== tokens.length) throw new Error("safeMath: trailing tokens");
  return value;
}
