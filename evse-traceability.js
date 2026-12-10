/* ============================================================
 * EVSE_TRACEABILITY —— 阶段5：需求 → 器件/网络 追溯矩阵
 * ------------------------------------------------------------
 * 每个架构定义一组“交付必需”需求（对应规格/PDF 条款），用器件位号模式匹配。
 * 输出矩阵：需求 → 证据器件；覆盖/缺失。供审计 F07 与交付审查。
 * 诚实边界：这是“条款→位号存在性”追溯，不代替条款语义的完整验证。
 * ============================================================ */
window.EVSE_TRACEABILITY = (function () {
  'use strict';

  const REQ = {
    evse: [
      ['R1', '交流进线隔离/断路/浪涌/剩余电流', ['^QS1$', '^QF1$', '^FV1$', '^RCM1$']],
      ['R2', '直流母线', ['^WB1$', '^WB2$']],
      ['R3', '枪口熔断+正负接触器+电子锁+连接器', ['^FU2$', '^K1P$', '^K1N$', '^YV1$', '^XS1$']],
      ['R4', '交流与直流计量', ['^PJ1$']],
      ['R5', '母线泄放回路', ['^K0$', '^RS0$']],
      ['R6', '急停/安全链', ['^SB1$']],
      ['R7', '保护接地母排', ['^PE1$']]
    ],
    mwess: [
      ['R1', '双路交流进线', ['^XT1$', '^XT2$', '^QF1$', '^QF2$']],
      ['R2', 'AC/DC 模块阵列', ['^A1$', '^A6$']],
      ['R3', 'DC/DC 模块阵列', ['^D1$', '^D24$']],
      ['R4', '双枪出口', ['^XG1$', '^XG2$']],
      ['R5', '双储能柜（进线/断路器/主正主负/预充）', ['^ES1A$', '^ES2A$', '^QFB1$', '^KMP1$', '^KMN1$', '^KMR1$']],
      ['R6', '硬线安全链', ['^SR1$']],
      ['R7', '交流计量', ['^PJ1$']],
      ['R8', '绝缘监测', ['^RI1$']]
    ],
    starring: [
      ['R1', 'AC/DC 组 + KA/KB 投切', ['^GA1$', '^KA1$', '^KB1$']],
      ['R2', '母线A/B', ['^WBA$', '^WBB$']],
      ['R3', 'KC 直供 / KS 储能母线投切', ['^KC1$', '^KS1$']],
      ['R4', '储能柜主正/主负+预充', ['^KM1P$', '^KM1N$', '^KMp1$', '^GB1$']],
      ['R5', 'DC/DC 星形簇 + KG±', ['^KG1P$', '^WCL1$']],
      ['R6', '环网 S/T 分段联络', ['^S1a$', '^T23$', '^T41$']],
      ['R7', '枪口熔断/接触器/IMD', ['^FO1$', '^KO1P$', '^IMD1$', '^XS1$']],
      ['R8', '硬线安全链', ['^SB1$', '^SR1$']]
    ],
    grouping: [
      ['R1', 'AC/DC 组 + KA/KB 投切', ['^GA1$', '^KA1$', '^KB1$']],
      ['R2', '母线A/B', ['^WBA$', '^WBB$']],
      ['R3', 'KC 直供 / KS 储能母线投切', ['^KC1$', '^KS1$']],
      ['R4', '储能柜主正/主负+预充', ['^KM1P$', '^KM1N$', '^KMp1$', '^GB1$']],
      ['R5', 'DC/DC 分组 + KG±（G1 整组 / G2 子组）', ['^KG1P$', '^WCL1$']],
      ['R6', '枪口熔断/接触器/IMD', ['^FO1$', '^KO1P$', '^IMD1$', '^XS1$']],
      ['R7', '硬线安全链', ['^SB1$', '^SR1$']]
    ]
  };

  function matrix(design) {
    const fam = (design.params && design.params.family) || 'evse';
    const reqs = REQ[fam] || REQ.evse;
    const ids = (design.devices || []).map(function (d) { return String(d.id); });
    const rows = reqs.map(function (r) {
      const evidence = [];
      const missing = [];
      r[2].forEach(function (pat) {
        const re = new RegExp(pat);
        const hit = ids.filter(function (id) { return re.test(id); });
        if (hit.length) evidence.push(hit[0]); else missing.push(pat);
      });
      return { id: r[0], text: r[1], evidence: evidence, missing: missing, covered: missing.length === 0 };
    });
    const missingAll = rows.filter(function (r) { return !r.covered; });
    return {
      family: fam, rows: rows, total: rows.length,
      covered: rows.length - missingAll.length, missing: missingAll.map(function (r) { return r.id; }),
      note: '条款→位号存在性追溯；不代替条款语义的完整验证与专业签署'
    };
  }

  return { VERSION: '1.0.0', REQ: REQ, matrix: matrix };
})();
if (typeof module !== 'undefined' && module.exports) module.exports = window.EVSE_TRACEABILITY;