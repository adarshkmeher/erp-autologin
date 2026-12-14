import { createRequire } from 'node:module';
import { readFile } from 'node:fs/promises';
import assert from 'node:assert/strict';

const axe = await readFile(createRequire(import.meta.url).resolve('axe-core/axe.min.js'), 'utf8');

// Both Playwright pages and the real Chrome action target support evaluation.
// Inject only in tests. The site and extension have no runtime dependency.
export async function audit(target, label) {
  if (!await target.evaluate('typeof axe === "object"')) {
    await target.evaluate(axe + '\n;void 0');
  }
  const violations = await target.evaluate(`(async () => {
    await document.fonts.ready;
    const { violations } = await axe.run(document, {
      runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'best-practice'] },
    });
    return violations.map(item => [item.id, item.nodes.map(node => node.target)]);
  })()`);
  assert.deepEqual(violations, [], 'Accessibility violations in ' + label);
}
