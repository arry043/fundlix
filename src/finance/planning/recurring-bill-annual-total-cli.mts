import { readFileSync } from 'node:fs';
import { parseArgs } from 'node:util';

function integer(value: unknown, field: string, minimum: number): number {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < minimum) {
    throw new Error(`${field} must be a safe integer of at least ${minimum}`);
  }
  return value;
}

// JSON.parse rounds before validation, so a fractional literal near the
// safe-integer limit (9007199254740990.1) would look like a safe integer.
// Check the raw literal exactly instead of the parsed number.
function exactInteger(source: string, field: string): number {
  const match = /^(-?)(\d+)(?:\.(\d+))?(?:[eE]([+-]?\d+))?$/.exec(source);
  const fail = (): never => {
    throw new Error(`${field} must be a safe integer`);
  };
  if (!match) fail();
  const [, sign, whole, fraction = '', exponent] = match as RegExpExecArray;
  const digits = (whole + fraction).replace(/^0+/, '');
  if (!digits) return 0;
  const shift = (exponent ? Math.max(-1e9, Math.min(1e9, Number(exponent))) : 0) - fraction.length;
  let integerDigits: string;
  if (shift >= 0) {
    if (digits.length + shift > 16) fail();
    integerDigits = digits + '0'.repeat(shift);
  } else {
    const cut = digits.length + shift;
    if (cut <= 0 || /[1-9]/.test(digits.slice(cut))) fail();
    integerDigits = digits.slice(0, cut);
  }
  const value = BigInt(sign + integerDigits);
  if (value > BigInt(Number.MAX_SAFE_INTEGER) || value < -BigInt(Number.MAX_SAFE_INTEGER)) {
    fail();
  }
  return Number(value);
}

try {
  const { values } = parseArgs({ options: { input: { type: 'string' } } });
  if (!values.input) throw new Error('Expected --input FILE|-');
  const text = readFileSync(values.input === '-' ? 0 : values.input, 'utf8');
  // Capture the raw number literal for each field at the top level, since the
  // parsed value may already have been rounded (see exactInteger above).
  const sources = new Map<string, { holder: unknown; source: string }>();
  const data = JSON.parse(
    text,
    function (this: unknown, key: string, value: unknown, context?: { source?: string }) {
      if (
        (key === 'paymentCents' || key === 'paymentsPerYear') &&
        typeof value === 'number' &&
        context?.source
      ) {
        sources.set(key, { holder: this, source: context.source });
      }
      return value;
    }
  );
  const field = (name: string, minimum: number): number => {
    const entry = sources.get(name);
    const value = entry && entry.holder === data ? exactInteger(entry.source, name) : data?.[name];
    return integer(value, name, minimum);
  };
  const paymentCents = field('paymentCents', 0);
  const paymentsPerYear = field('paymentsPerYear', 1);

  // Only multiply the supplied count. This total does not predict future payments.
  const annualTotal = BigInt(paymentCents) * BigInt(paymentsPerYear);
  if (annualTotal > BigInt(Number.MAX_SAFE_INTEGER)) {
    throw new Error('annualTotalCents would exceed the safe integer range');
  }
  console.log(
    JSON.stringify({ paymentCents, paymentsPerYear, annualTotalCents: Number(annualTotal) })
  );
} catch (error) {
  console.error(error instanceof SyntaxError ? 'Invalid JSON' : (error as Error).message);
  process.exitCode = 1;
}
