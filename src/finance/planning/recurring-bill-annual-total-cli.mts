import { readFileSync } from 'node:fs';
import { parseArgs } from 'node:util';

function integer(value: unknown, field: string, minimum: number): number {
  if (typeof value !== 'number' || !Number.isSafeInteger(value) || value < minimum) {
    throw new Error(`${field} must be a safe integer of at least ${minimum}`);
  }
  return value;
}

try {
  const { values } = parseArgs({ options: { input: { type: 'string' } } });
  if (!values.input) throw new Error('Expected --input FILE|-');
  const data = JSON.parse(readFileSync(values.input === '-' ? 0 : values.input, 'utf8'));
  const paymentCents = integer(data?.paymentCents, 'paymentCents', 0);
  const paymentsPerYear = integer(data?.paymentsPerYear, 'paymentsPerYear', 1);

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
