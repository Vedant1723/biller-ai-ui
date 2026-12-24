import { Branch, Rule, Scalar, Test, View } from './models';

/** Everything that a branch asks for. */
export const testsOf = (branch: Branch): Test[] => [{ field: branch.field, operator: branch.operator, ...('value' in branch ? { value: branch.value } : {}) }, ...(branch.also ?? [])];
const text = (value: Scalar | undefined) => (value === null || value === undefined ? '' : String(value));
const number = (value: string) => (value.trim() && !Number.isNaN(Number(value)) ? Number(value) : null);

/** Is this comparison true for a field with this value? The backend writes it the same way: a field that is empty is not there. */
export function holds(test: Test, value: string | null | undefined): boolean {
  const there = value !== null && value !== undefined && value !== '';
  if (test.operator === 'exists' || test.operator === 'not_exists') return there === (test.operator === 'exists');
  if (!there) return false;
  if (Array.isArray(test.value)) return test.value.map(text).includes(value) === (test.operator === 'in');
  const [one, two, wanted] = [number(value), number(text(test.value)), text(test.value)];
  if (test.operator === 'eq' || test.operator === 'ne') return (value === wanted || (typeof test.value === 'number' && one === two)) === (test.operator === 'eq');
  return one !== null && two !== null && { gt: one > two, gte: one >= two, lt: one < two, lte: one <= two }[test.operator as 'gt']!;
}
/** Which branch counts for the sample: its place, or -1 for the one at the end. */
export function branchOf(rule: Rule, view: View): number {
  const value = (name: string) => view.sources.find((s) => s.name === name)?.value;
  return rule.branches.findIndex((b) => testsOf(b)[b.any ? 'some' : 'every']((t) => holds(t, value(t.field))));
}
/** What it writes for the sample, before it is written in another way. */
export function written(rule: Rule, view: View): string {
  const at = branchOf(rule, view);
  const [value, from] = at < 0 ? [rule.else, rule.else_from] : [rule.branches[at].then, rule.branches[at].from];
  return from ? (view.sources.find((s) => s.name === from)?.value ?? '') : text(value);
}
