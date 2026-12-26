# Claude 审计结论核实与修复合并记录（2026-12-26）

来源：`schematic/claude-审计/`（报告 docx、`evse-fix-2026-12.patch`、修复副本 `deploy_fixed_2026-12`）。

## 1. 结论核实：成立

用当前（修复前）代码逐条实测，Claude 报告的核心断言均成立：

| Claude 断言 | 核实结果 |
|---|---|
| `std` 只改标签不改电气（所有标准都是 AC 400V、750V 母线） | 成立：gb/ccs1/nacs/chademo 的 XT1 均为 `AC 400V …`、WB1 400V、WB2 750V（CHAdeMO 也应 ≤500V） |
| GB 枪标注 9 芯但只画 7 端子、缺 A+/A− | 成立：`XS1` pins = DC+,DC-,PE,S+,S-,CC1,CC2；无 KA 继电器 |
| 枪电流/母线电压无标准连接器限值检查 | 成立：无 M01/M02 规则 |
| ESS 额定值写死（315A/200A/50A/30Ω），与容量无关；接触器<熔断器 | 成立：essKwh 100→400 仅 GB/WB3/M9 变，FB/KB/RB 完全不变（Fuse 315A > 主接触器 200A） |
| 储能变换器 M9 功率按 esseKwh/2 估算、未计入母线/进线额定 | 成立：100kWh→`50kW 级 待复核`；400kWh→`200kW 级 待复核` |
| 模块直接挂 WB1、无支路保护；M9 直接挂母线无断路器 | 成立：无任何 `QM*` 器件 |
| kw/moduleKw/枪数无一致性校验 | 成立：无 M03–M06 检查，可生成 `kw=50/moduleKw=200` 等组合 |
| F06 直流电流按 `kW*1000/gunA` 算（量纲错）、所有断路器套总进线电流 | 成立：`evse-devicelib.js` 旧 `dcGroup=960A`；EVSE F06 23 项中 18 项不足多为误报（QF2/QF3/K0/FU2/K1P…） |
| geocheck 的 `iso()` 毫米/单位混算（2A0 误判 A1） | 成立：`g <= Math.max(w / MM_PER_UNIT, …)` 把 mm 再除 0.25 |
| 渲染横幅把 byLabel 网络标号算作"未完成连接" | 成立：横幅只判断有没有 wire，没有排除 `n.byLabel`（红色虚线块已排除，口径不一致） |
| 走线压端子/穿本体/重叠等几何缺陷 | 成立（我们 12-15 的独立审计也得到同样结论） |

## 2. 应用的修改

以三方合并（base = 用补丁反推的 Claude 基线，ours = 当前主分支，theirs = 修复副本）合入，保留了此后的
UI 改动（只显示位号、选中显示名称/规格/内嵌标题）与文字随图幅缩放（F05）。补丁基线/修复副本是 CRLF，已统一为 LF 后合并。

**evse-core.js（2.2.0）**
- 新增 `STD_ELEC` 标准电气参数表：GB 380V / CCS2 400V / CCS1·NACS 480V / CHAdeMO 400V（母线 500V）；
  派生 `acA / modA / dcA / busA / essKw / essIbus / clI / gridKw / rPre / auxW` 并写入器件额定值；
- `derived`、`inputChecks` 暴露到设计；M01–M12 输入一致性检查（枪电流/母线电压/模块功率/枪数/单枪容量/模块显示上限/单簇容量/储能假设/耦合方式/未用 ESS 提示/电压依据/GB A+/A−）；
- GB 枪 9 端子 + `A+`/`A−`（经 2P 继电器 `KA{g}` 由 CCU 控制、12V 辅源供电，T2 功率随枪数）；
- 每模块 4P 支路断路器 `QM{i}`（≥1.25×模块电流）；储能变换器 `QM9`（DC 耦合 2P 直流 / AC 耦合 4P）；
- ESS 熔断器/主正主负接触器/预充接触器/预充电阻按簇电流与 1.25× 裕度推导；M9 功率 = 容量 × C（0.5C 假设）、电池 640V（200S LFP）写明假设；
- 模块、枪、储能电流随网侧电压/母线电压/容量变化，进入对应规格文字。

**evse-devicelib.js**
- `nodeCurrents(p, derived)`：EVSE 优先用 `design.derived`；`evseCurrentOf(id)` 按支路精确映射（XT1/QS1/QF1/KM1/WB1→acMain；QM{n}→模块电流；QM9→储能变换器；FU1/TA1/PJ2→模块直流；WB2→母线；FU/枪接触器/XS→枪电流；FB/KB→簇电流；WB3→电池电流），QF2/QF3/K0/RS0/KA/KB 预充不再误比较。

**evse-geo.js**
- 审计接入 `EVSE_NETCHECK`（N01–N07）与 `M01–M12`；`netlistFail` 纳入 N01–N05；
- `place()` 给 QM/KA/QM9 留位；几何后处理 `relocateFlags`（电源旗标移位）、`fixEndApproach`（线端进线方向）、`separateParallel`（异网平行/共线分离）、`snapNearOrtho`（近正交吸附），全程用 `repairVec` 验收不回退；generate 末尾调用。

**evse-netcheck.js（新）**
- 独立网表导通图校核 N01 悬空 / N02 极性短路 / N03 跨电压域 / N04 全断后隔离 / N05 GB A+/A− 受控 / N06 模块支路保护 / N07 储能变换器隔离。已登记到 index.html、worker、e2e 加载器和 export-mwess。

**evse-geocheck.js**：电源旗标外框净空 3px（仍 8px 对其他器件）；`iso(wmm,hmm)` 单位修正（2A0 正确报 `>A0`）。
**evse-render.js**：byLabel 不计入未完成横幅；对导入不完整工程缺 devices/nets 做空值保护。
**evse-labelfix.js**：追加细粒度标签候选位；压器件本体权重 5000（高于压线 300）。
**evse-worker.js / index.html / README / package.json / scripts / tests**：加载与测试登记（新增 tests/netcheck.test.js、tests/evse-mapping.test.js）。

## 3. 合并后验证

- `npm run test:unit` → **78/78 通过**（含新增 12 项 netcheck + evse-mapping）。
- `npm run test:e2e` → **4/4 通过**。
- 重新生成基线与 `docs/audit-status.md`（`node scripts/audit-snapshot.js --update-baseline`）：
  - EVSE：器件 229→246、网络 323→355、走线 289→317；阻断 C03/C05/C14/C15 → **C05/C14/C15**；
    **F06 清零**（29 项校核 29 通过）；C15：端子压线 5→7、穿本体 16→8；C08 15→21；C16 187→150；E06 153→164；
    N01–N07 全部 PASS；M 系列按预期 info；F05 仍 pass（文字缩放保留）。
  - MWESS 不变：860/1270/996，阻断 B02/C03/C15，16 未布线。
  - 星环/分组不变：各 0 阻断，仍 REVIEW。
- 实测确认：标准→网侧电压（GB 380/CCS2 400/CCS1·NACS 480/CHAdeMO 400, 母线 500V）；
  GB XS1 9 端子（含 A+/A−）；`KA1/KA2` 存在；`QM1–QM4` 支路断路器存在；ESS 100→400kWh 时 FB1/KB1P/QM9 100→400A；
  `ccs1 500A` 产生 M01 warn。

## 4. 仍未解决（如实）

- **EVSE 仍未达可交付**：7 个场景仍是 D 级、BLOCKED，残留 C05/C14/C15（密集区：RI1/RCM1/PJ/QS1/T2）与 C02/C11 等；C08/C16 仍高。
  根因是写死坐标布局 + 2A0 单页（需按 P0 重写布局/拆页）。
- **M01–M12 目前只进入审计清单**，输入表单尚未做实时提示/错误级禁止出图（P0 建议）。
- 器件额定/来源仍为假设级；标准电压/电流门限是工程默认值，未对照标准原文；Icu/短路/压降未校核。
- MWESS/星环/分组未动（与 Claude 报告一致）；其 F06 假说与告警仍存在。
- 枪熔断器单极（仅 DC+）、DC+/DC− 同色、RCM 只有软件切除等已知缺陷未改。
- 本报告仅基于平台自审 + 新增网表校核 + 独立审计，不能替代注册电气工程师校审。
