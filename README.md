# 医保差异归因申诉生成器

[![npm version](https://img.shields.io/npm/v/medicare-reconciliation-appeal-generator)](https://www.npmjs.com/package/medicare-reconciliation-appeal-generator)
[![License: MIT](https://img.shields.io/npm/l/medicare-reconciliation-appeal-generator)](https://opensource.org/licenses/MIT)
[![Node.js Version](https://img.shields.io/node/v/medicare-reconciliation-appeal-generator)](https://nodejs.org/)

## 项目简介

医保差异归因申诉生成器（Medicare Reconciliation Appeal Generator）是一款面向医院医保办、信息科工作人员的 CLI 工具。

输入 His 结算数据 CSV 与医保平台回传 CSV，自动检测逐条差异、归因分类、生成结构化申诉材料草稿，输出 CLI 摘要 + HTML 差异报告，帮助医保办高效完成月度对账申诉工作。

## 核心功能

- **差异检测**：按病历号+项目编码做两表关联，检测金额差异、数量差异、审核状态差异
- **归因分类**：基于 YAML 规则配置，自动匹配差异类型与归因原因（药品编码对照缺失、诊疗项目对照缺失、限适应症用药等）
- **申诉材料生成**：生成结构化 Markdown 申诉材料，按病历号汇总，支持逐条字段对照
- **HTML 差异报告**：生成可读性强的 HTML 报告，含汇总统计、差异明细、申诉草稿展开

## 技术栈

- **Node.js / TypeScript**：类型安全，编译到 JavaScript
- **csv-parse**：CSV 文件解析
- **js-yaml**：YAML 规则配置解析
- **cli-progress**：处理进度条
- **chalk**：彩色 CLI 输出

## 项目结构

```
medicare-reconciliation-appeal-generator/
├── src/                    # TypeScript 源代码
├── config/                 # YAML 规则配置
├── data/
│   └── sample/            # 示例数据
├── templates/             # 申诉材料模板
├── dist/                  # 编译输出
├── .gitignore
├── README.md
├── package.json
└── tsconfig.json
```

## 安装

```bash
# 克隆项目
git clone <repository-url>
cd medicare-reconciliation-appeal-generator

# 安装依赖
npm install

# 编译 TypeScript
npm run build
```

## 使用方法

### 基本用法

```bash
npm start -- --his data/sample/his_settlement_sample.csv --insurance data/sample/insurance_reconciliation_sample.csv --output ./output --format both
```

### 命令行参数

| 参数 | 说明 | 必填 | 默认值 |
|------|------|------|--------|
| `--his <path>` | His 结算数据 CSV 路径 | 是 | - |
| `--insurance <path>` | 医保平台回传 CSV 路径 | 是 | - |
| `--output <path>` | 输出目录 | 否 | `./output` |
| `--format <type>` | 输出格式：`cli`/`html`/`both` | 否 | `both` |
| `--rules <path>` | 归因规则 YAML 路径 | 否 | `./config/attribution-rules.yaml` |
| `--field-map <path>` | CSV 字段映射配置文件 | 否 | - |
| `--dry-run` | 只解析和检测，不生成报告 | 否 | `false` |
| `--verbose` | 显示详细处理日志 | 否 | `false` |

### 环境变量配置

工具支持通过 `.env` 文件设置默认配置，简化重复使用时的命令行参数。

#### 配置优先级

命令行参数 > 环境变量 > 默认值

#### .env.example 示例

复制项目根目录的 `.env.example` 为 `.env`，然后填入实际值：

```bash
cp .env.example .env
```

#### 支持的环境变量

| 环境变量 | 说明 | 默认值 |
|----------|------|--------|
| `MEDICARE_RULES_PATH` | 归因规则 YAML 文件路径 | `./config/attribution-rules.yaml` |
| `MEDICARE_OUTPUT_DIR` | 默认输出目录 | `./output` |
| `MEDICARE_DEFAULT_FORMAT` | 默认输出格式：`cli`/`html`/`both` | `both` |
| `MEDICARE_FIELD_MAP` | 默认字段映射 JSON 文件路径 | - |
| `MEDICARE_BATCH_OUTPUT` | 默认批量申诉材料 HTML 导出路径 | - |
| `MEDICARE_VERBOSE` | 是否启用 verbose 日志 | `false` |
| `MEDICARE_DRY_RUN` | 是否启用 dry-run 模式 | `false` |

#### 示例 .env 配置

```bash
MEDICARE_RULES_PATH=./config/attribution-rules.yaml
MEDICARE_OUTPUT_DIR=./output
MEDICARE_DEFAULT_FORMAT=both
MEDICARE_VERBOSE=false
MEDICARE_DRY_RUN=false
```

### CSV 输入格式

#### His 结算数据 (his_settlement_sample.csv)

| 字段名 | 说明 | 示例 |
|--------|------|------|
| 病历号 | 患者唯一标识 | A001 |
| 项目编码 | 收费项目编码 | YP001 |
| 项目名称 | 收费项目名称 | 阿莫西林胶囊 |
| 数量 | 收费数量 | 2 |
| 金额 | 收费金额 | 45.00 |
| 医保分类 | 医保项目分类 | 甲类 |
| 科室 | 收费科室 | 内科 |
| 住院天数 | 住院时长 | 5 |
| 入院日期 | 入院时间 | 2026-01-01 |
| 出院日期 | 出院时间 | 2026-01-05 |

#### 医保回传数据 (insurance_reconciliation_sample.csv)

| 字段名 | 说明 | 示例 |
|--------|------|------|
| 病历号 | 患者唯一标识 | A001 |
| 项目编码 | 项目编码 | YP001 |
| 项目名称 | 项目名称 | 阿莫西林胶囊 |
| 认定数量 | 医保认定数量 | 2 |
| 认定金额 | 医保认定金额 | 40.00 |
| 审核状态 | 审核结果 | 已通过 |
| 扣除原因代码 | 差异原因代码 | E001 |
| 扣除金额 | 被扣除金额 | 5.00 |
| 备注 | 额外说明 | - |

### YAML 规则配置

归因规则在 `config/attribution-rules.yaml` 中配置，支持按扣除原因代码或金额差异特征匹配。

#### 内置归因类别

| 类别 ID | 名称 | 说明 |
|---------|------|------|
| DRUG_CODE_MAPPING_MISSING | 药品编码对照缺失 | HIS药品编码与医保目录未完成对照 |
| PROCEDURE_CODE_MAPPING_MISSING | 诊疗项目对照缺失 | 诊疗项目编码未完成对照 |
| DRUG_INDICATION_LIMITED | 限适应症用药 | 用药不符合医保支付适应症限制 |
| BILLING_LEVEL_MISMATCH | 结算层级差异 | 计费项目等级与医保目录要求不一致 |
| BED_DAYS_MISMATCH | 床位费结算天数差异 | 床位费计费天数与医保认定住院天数不一致 |
| MATERIAL_CODE_MAPPING_MISSING | 材料编码对照缺失 | 医用耗材编码与医保目录未完成对照 |
| DIAGNOSIS_BILLING_MISMATCH | 诊断与计费项目不符 | 计费项目与患者诊断或支付条件不符 |
| DUPLICATE_BILLING | 重复计费 | 同一项目被多次计费或打包项目重复收取 |
| INFANT_PRICING_MISMATCH | 婴幼儿费用标准差异 | 儿童项目未按医保特殊支付标准计费 |
| OTHER_MISC | 其他差异 | 兜底类别（数量差异、数据传输错误等） |

#### 如何扩展归因类别

步骤 1：在 `config/attribution-rules.yaml` 的 `attributionCategories` 数组中添加新类别：

```yaml
  - id: YOUR_NEW_CATEGORY_ID      # 唯一ID，英文下划线命名
    name: 你的新类别名称             # 中文显示名称
    description: |                 # 类别描述（可选）
      详细说明此类差异的特征和原因
    reasonTemplate: |             # 申诉材料中的原因说明模板
      项目「{itemName}」（编码：{itemCode}）
      HIS结算{hisAmount}元，医保认定{recognizedAmount}元，差异{diffAmount}元。
      具体原因说明...
    typicalIndicators:            # 匹配指标（至少配置一项）
      rejectionCodes:              # 扣除原因代码精确匹配
        - "代码1"
        - "代码2"
      amountPatterns:              # 金额差异特征（可选）
        - diffAmountGreaterThanZero: true
      itemNamePatterns:            # 项目名称特征（可选）
        - contains: ["关键词1", "关键词2"]
    suggestedAppealAngle: |         # 建议申诉角度
      申诉时应重点说明...
```

步骤 2：重启工具，新类别自动生效。

#### 可用变量占位符

在 `reasonTemplate` 和 `suggestedAppealAngle` 中可使用以下占位符：

| 占位符 | 说明 |
|--------|------|
| `{itemCode}` | 项目编码 |
| `{itemName}` | 项目名称 |
| `{hisAmount}` | HIS结算金额 |
| `{recognizedAmount}` | 医保认定金额 |
| `{diffAmount}` | 差异金额 |
| `{patientId}` | 病历号 |
| `{department}` | 科室 |
| `{insuranceCategory}` | 医保分类 |
| `{rejectionCode}` | 扣除原因代码 |

#### 地区适配

不同省市医保局的扣除原因代码体系可能略有差异。如需适配当地医保局规则：

1. 调整 `typicalIndicators.rejectionCodes` 中的代码列表
2. 参考当地医保局官方发布的审核规则文档
3. 可通过 `--rules <path>` 指定自定义规则文件

#### 规则匹配优先级

匹配按以下优先级顺序进行，命中即归因：

1. **扣除原因代码精确匹配**：优先匹配 `rejectionCodes` 中配置的原因代码
2. **项目名称+医保分类特征匹配**：按 `itemNamePatterns` 和 `insuranceCategory` 联合匹配
3. **金额差异模式匹配**：按 `amountPatterns` 金额特征匹配
4. **兜底**：无法匹配时标记为 `OTHER_MISC`

## 输出说明

### CLI 摘要

彩色输出，直接打印到终端，包含：

- 总差异数、各类型差异数量及占比（ASCII 条形图）
- 金额差异总额
- Top N（默认 3 条）金额差异最大的记录高亮显示
- 按归因类型分布的处理优先级建议

### HTML 差异报告

路径：`dist/report.html`

包含以下内容：

- **汇总统计区**：总差异数、各类型数量、金额差异总额（SVG 饼图 + CSS 条形图）
- **差异明细表**：可按列排序，病历号、项目名称、差异类型、金额等
- **申诉草稿展开**：点击每行可展开查看该条差异的完整申诉材料草稿

> **注意**：`dist/` 为编译输出目录，运行 `npm run build` 后自动生成。实际运行时 HTML 报告输出到 `--output` 参数指定目录。

### 申诉材料 Markdown

路径：`templates/generated-appeals/`

- 按病历号分别生成 Markdown 文件（如 `appeal-A001.md`）
- 每个文件包含：申诉说明头部、病历汇总表、逐条差异详情（归因原因+字段对照）、签名栏
- 文件为初稿，需人工核实后提交

### 输出目录结构（示例）

```
output/
├── report.html              # HTML 差异报告
└── appeals/                 # 申诉材料目录（可指定）
    ├── appeal-A001.md       # 病历号 A001 的申诉材料
    ├── appeal-A002.md
    └── ...
```

### 完整输出示例

```bash
npm start -- \
  --his data/sample/his_settlement_sample.csv \
  --insurance data/sample/insurance_reconciliation_sample.csv \
  --output ./output \
  --format both
```

预期输出：

```
✔ 已完成：解析 His 结算数据（20 条记录）
✔ 已完成：解析医保回传数据（20 条记录）
✔ 已完成：检测差异（9 条差异）
✔ 已完成：归因分类（9 条已归因）

========================================
          医保差异归因申诉生成器
========================================

📊 差异统计摘要
────────────────────────────────────────
总差异数：9 条
💰 金额差异总额：¥285.00

各类型差异分布：
  药品编码对照缺失   ████████████  5 条 (55.6%)
  诊疗项目对照缺失   ████          2 条 (22.2%)
  限适应症用药       ██            1 条 (11.1%)
  其他差异           ██            1 条 (11.1%)

💡 处理建议
────────────────────────────────────────
药品编码对照缺失占比最高（55.6%），
建议优先联系信息科补充对照表，再提交申诉。

📁 输出文件
────────────────────────────────────────
HTML 报告：./output/report.html
申诉材料：./templates/generated-appeals/

✨ 完成！共耗时 1.23s
```

## 常见问题

**Q: CSV 字段名与示例不一致怎么办？**
A: 使用 `--field-map` 参数指定字段映射配置文件，或在 `.env` 中配置默认映射。

**Q: 申诉材料可以直接提交吗？**
A: 生成的申诉材料为初稿，需人工核实后提交，本工具不承担申诉结果责任。

## 贡献指南

欢迎贡献代码！本项目扩展方式主要是添加新的归因类别。

### 添加新的归因类别

步骤 1：在 `config/attribution-rules.yaml` 的 `attributionCategories` 数组中添加新类别：

```yaml
  - id: YOUR_NEW_CATEGORY_ID      # 唯一ID，英文下划线命名
    name: 你的新类别名称             # 中文显示名称
    description: |                 # 类别描述（可选）
      详细说明此类差异的特征和原因
    reasonTemplate: |             # 申诉材料中的原因说明模板
      项目「{itemName}」（编码：{itemCode}）
      HIS结算{hisAmount}元，医保认定{recognizedAmount}元，差异{diffAmount}元。
      具体原因说明...
    typicalIndicators:            # 匹配指标（至少配置一项）
      rejectionCodes:              # 扣除原因代码精确匹配
        - "代码1"
        - "代码2"
      amountPatterns:              # 金额差异特征（可选）
        - diffAmountGreaterThanZero: true
      itemNamePatterns:            # 项目名称特征（可选）
        - contains: ["关键词1", "关键词2"]
    suggestedAppealAngle: |         # 建议申诉角度
      申诉时应重点说明...
```

步骤 2：重启工具，新类别自动生效。

详细的可用量占位符和规则匹配优先级请参考上方「YAML 规则配置」章节。

### 提交流程

1. Fork 本项目
2. 创建特性分支 (`git checkout -b feature/amazing-feature`)
3. 提交更改 (`git commit -m 'Add some amazing feature'`)
4. 推送到分支 (`git push origin feature/amazing-feature`)
5. 创建 Pull Request

## 免责声明

本工具生成的申诉材料为初稿，需人工核实后提交，不承担申诉结果责任。使用本工具即表示同意此免责条款。

## License

MIT License

---

## 支持作者

如果您觉得这个项目对您有帮助，欢迎打赏支持！
Wechat:gdgdmp
![Buy Me a Coffee](buymeacoffee.png)

**Buy me a coffee (crypto)**

| 币种 | 地址 |
|------|------|
| BTC | `bc1qc0f5tv577z7yt59tw8sqaq3tey98xehy32frzd` |
| ETH / USDT | `0x3b7b6c47491e4778157f0756102f134d05070704` |
| SOL | `6Xuk373zc6x6XWcAAuqvbWW92zabJdCmN3CSwpsVM6sd` |
