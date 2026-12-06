/* lead: 从最终验证产物更新 e2e 基线与审计状态文档（与 scripts/audit-snapshot.js --update-baseline 同格式，
 * 但复用 _lead_full_verify.js 的产物，避免重复 generate） */
const path = require('node:path');
const fs = require('node:fs');
const ROOT = path.join(__dirname, '..');
const e2e = require(path.join(ROOT, 'tests', 'e2e-scenarios.js'));

const artifacts = [];
Object.keys(e2e.SCENARIOS).forEach(key => {
  const f = path.join(__dirname, '_lead_' + key + '-audit.json');
  const a = JSON.parse(fs.readFileSync(f, 'utf8'));
  artifacts.push(a);
});

const baseline = {
  schema: 'evse-e2e-baseline/v1',
  generatedAt: new Date().toISOString(),
  note: '违规计数只允许下降。修复后运行 node scripts/audit-snapshot.js --update-baseline。',
  scenarios: {}
};
artifacts.forEach(a => {
  baseline.scenarios[a.scenario.key] = {
    name: a.scenario.name,
    params: a.scenario.params,
    devices: a.devices,
    nets: a.nets,
    wires: a.wires,
    unrouted: a.unrouted,
    grade: a.grade,
    status: a.status,
    blocking: a.blocking,
    violations: a.violations
  };
});
fs.writeFileSync(path.join(ROOT, 'tests', 'e2e-baseline.json'), JSON.stringify(baseline, null, 2) + '\n');
fs.writeFileSync(path.join(ROOT, 'docs', 'audit-status.md'), e2e.statusMarkdown(artifacts) + '\n');
/* 同步 out_audit 正式产物 */
artifacts.forEach(a => {
  fs.writeFileSync(path.join(ROOT, 'out_audit', a.scenario.key + '-audit.json'), JSON.stringify(a, null, 2));
});
console.log('baseline + audit-status updated from final verification artifacts');
artifacts.forEach(a => console.log(a.scenario.key + ': dev=' + a.devices + ' nets=' + a.nets + ' wires=' + a.wires + ' unrouted=' + a.unrouted + ' ' + a.grade + '/' + a.status + ' blocking=' + a.blocking.join(',') + ' violations=' + JSON.stringify(a.violations)));
