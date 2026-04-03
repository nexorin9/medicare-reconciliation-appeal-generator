/**
 * 申诉材料生成器
 * 负责将归类后的差异生成结构化的申诉材料 Markdown 文件
 */

import * as fs from 'fs';
import * as path from 'path';
import { ClassifiedDiscrepancy } from './attributionEngine';

/**
 * 生成选项
 */
export interface GenerateAppealOptions {
  /** 按病历号汇总（一个病历号一份申诉材料） */
  groupByPatient?: boolean;
  /** 包含字段对照表 */
  includeFieldComparison?: boolean;
  /** 单位名称 */
  organizationName?: string;
  /** 联系人 */
  contactName?: string;
  /** 联系电话 */
  contactPhone?: string;
  /** 申诉期间 */
  appealPeriod?: string;
  /** 模板文件路径 */
  templatePath?: string;
}

/**
 * 按病历号分组的差异
 */
interface PatientGroup {
  patientId: string;
  discrepancies: ClassifiedDiscrepancy[];
  totalDiffAmount: number;
}

/**
 * 读取模板文件
 */
function readTemplate(templatePath: string): string {
  if (!fs.existsSync(templatePath)) {
    throw new Error(`申诉模板文件不存在: ${templatePath}`);
  }
  return fs.readFileSync(templatePath, 'utf-8');
}

/**
 * 格式化金额
 */
function formatCurrency(amount: number): string {
  return amount.toFixed(2);
}

/**
 * 获取差异类型中文名称
 */
function getDiscrepancyTypeName(type: string): string {
  const typeMap: Record<string, string> = {
    'AMOUNT_MISMATCH': '金额差异',
    'QUANTITY_MISMATCH': '数量差异',
    'CODE_NOT_FOUND': '编码未找到',
    'ADJUSTED_TO_FULL_PAY': '全额扣除',
    'OTHER': '其他'
  };
  return typeMap[type] || type;
}

/**
 * 生成字段对照表
 */
function generateFieldComparisonTable(discrepancy: ClassifiedDiscrepancy): string {
  const hisRecord = discrepancy.hisRecord;
  const insuranceRecord = discrepancy.insuranceRecord;

  const rows = [
    '| 字段 | HIS 结算数据 | 医保认定数据 |',
    '|------|-------------|-------------|'
  ];

  // 基础字段对照
  const fieldMappings = [
    { label: '病历号', his: hisRecord.patientId, insurance: insuranceRecord?.patientId || '（医保无此记录）' },
    { label: '项目编码', his: hisRecord.itemCode, insurance: insuranceRecord?.itemCode || '（医保无此记录）' },
    { label: '项目名称', his: hisRecord.itemName, insurance: insuranceRecord?.itemName || '（医保无此记录）' },
    { label: '医保分类', his: hisRecord.insuranceCategory, insurance: '—' },
    { label: '数量', his: String(hisRecord.quantity), insurance: insuranceRecord ? String(insuranceRecord.recognizedQuantity) : '—' },
    { label: '金额', his: `¥${formatCurrency(hisRecord.amount)}`, insurance: insuranceRecord ? `¥${formatCurrency(insuranceRecord.recognizedAmount)}` : '—' },
    { label: '科室', his: hisRecord.department, insurance: '—' },
    { label: '住院天数', his: String(hisRecord.inpatientDays), insurance: '—' }
  ];

  // 医保特有字段
  if (insuranceRecord) {
    fieldMappings.push(
      { label: '审核状态', his: '—', insurance: insuranceRecord.auditStatus || '—' },
      { label: '扣除原因代码', his: '—', insurance: insuranceRecord.rejectionCode || '—' },
      { label: '扣除金额', his: '—', insurance: insuranceRecord.deductedAmount > 0 ? `¥${formatCurrency(insuranceRecord.deductedAmount)}` : '无' },
      { label: '备注', his: '—', insurance: insuranceRecord.remarks || '—' }
    );
  }

  for (const field of fieldMappings) {
    rows.push(`| ${field.label} | ${field.his} | ${field.insurance} |`);
  }

  return rows.join('\n');
}

/**
 * 生成单条差异详情
 */
function generateDiscrepancyDetail(
  index: number,
  discrepancy: ClassifiedDiscrepancy,
  includeFieldComparison: boolean
): string {
  const lines: string[] = [];

  lines.push(`### ${index}. ${discrepancy.hisRecord.itemName}（${discrepancy.hisRecord.itemCode}）`);
  lines.push('');
  lines.push(`- **病历号**: ${discrepancy.hisRecord.patientId}`);
  lines.push(`- **差异类型**: ${getDiscrepancyTypeName(discrepancy.discrepancyType)}`);
  lines.push(`- **HIS 金额**: ¥${formatCurrency(discrepancy.hisAmount)}`);
  lines.push(`- **医保认定金额**: ¥${formatCurrency(discrepancy.recognizedAmount)}`);
  lines.push(`- **差异金额**: ¥${formatCurrency(Math.abs(discrepancy.diffAmount))}`);

  if (discrepancy.diffQuantity !== 0) {
    lines.push(`- **HIS 数量**: ${discrepancy.hisQuantity}`);
    lines.push(`- **医保认定数量**: ${discrepancy.recognizedQuantity}`);
    lines.push(`- **差异数量**: ${Math.abs(discrepancy.diffQuantity)}`);
  }

  lines.push('');
  lines.push(`**归因分类**: ${discrepancy.attributionCategoryName}`);
  lines.push('');
  lines.push(`**原因说明**: ${discrepancy.filledReasonTemplate}`);
  lines.push('');
  lines.push(`**建议申诉角度**: ${discrepancy.suggestedAppealAngle}`);

  if (includeFieldComparison && discrepancy.insuranceRecord) {
    lines.push('');
    lines.push('**字段对照表**:');
    lines.push('');
    lines.push(generateFieldComparisonTable(discrepancy));
  }

  lines.push('');
  lines.push('---');
  lines.push('');

  return lines.join('\n');
}

/**
 * 按病历号分组
 */
function groupDiscrepanciesByPatient(discrepancies: ClassifiedDiscrepancy[]): PatientGroup[] {
  const patientMap = new Map<string, PatientGroup>();

  for (const discrepancy of discrepancies) {
    const patientId = discrepancy.hisRecord.patientId;
    if (!patientMap.has(patientId)) {
      patientMap.set(patientId, {
        patientId,
        discrepancies: [],
        totalDiffAmount: 0
      });
    }
    const group = patientMap.get(patientId)!;
    group.discrepancies.push(discrepancy);
    if (discrepancy.diffAmount > 0) {
      group.totalDiffAmount += discrepancy.diffAmount;
    }
  }

  return Array.from(patientMap.values());
}

/**
 * 生成病历汇总表
 */
function generatePatientSummaryRows(groups: PatientGroup[]): string {
  const rows: string[] = [];
  let index = 1;

  for (const group of groups) {
    // 获取第一条记录的科室信息作为参考
    const firstRecord = group.discrepancies[0];
    const department = firstRecord.hisRecord.department || '—';

    rows.push(`| ${index} | ${group.patientId} | 【患者姓名】 | ${department} | ${group.discrepancies.length} | ¥${formatCurrency(group.totalDiffAmount)} |`);
    index++;
  }

  return rows.join('\n');
}

/**
 * 生成申诉理由汇总
 */
function generateAppealReasonSummary(discrepancies: ClassifiedDiscrepancy[]): string {
  // 按归因分类统计
  const categoryCount = new Map<string, { count: number; totalAmount: number }>();

  for (const d of discrepancies) {
    const catName = d.attributionCategoryName;
    if (!categoryCount.has(catName)) {
      categoryCount.set(catName, { count: 0, totalAmount: 0 });
    }
    const stats = categoryCount.get(catName)!;
    stats.count++;
    if (d.diffAmount > 0) {
      stats.totalAmount += d.diffAmount;
    }
  }

  const lines: string[] = [];
  lines.push('1. 差异分布情况：');

  const sortedCategories = Array.from(categoryCount.entries())
    .sort((a, b) => b[1].count - a[1].count);

  for (const [catName, stats] of sortedCategories) {
    lines.push(`   - ${catName}：${stats.count}条，金额 ¥${formatCurrency(stats.totalAmount)}`);
  }

  return lines.join('\n');
}

/**
 * 生成归因分析汇总
 */
function generateAttributionSummary(discrepancies: ClassifiedDiscrepancy[]): string {
  const lines: string[] = [];
  const categories = new Set(discrepancies.map(d => d.attributionCategoryName));

  let index = 1;
  for (const catName of categories) {
    const catDiscrepancies = discrepancies.filter(d => d.attributionCategoryName === catName);
    const firstD = catDiscrepancies[0];

    lines.push(`${index}. **${catName}**（${catDiscrepancies.length}条）`);
    lines.push(`   - 典型原因：${firstD.filledReasonTemplate}`);
    lines.push('');
    index++;
  }

  return lines.join('\n');
}

/**
 * 生成建议申诉角度汇总
 */
function generateSuggestedAppealAngleSummary(discrepancies: ClassifiedDiscrepancy[]): string {
  const angles = new Set(discrepancies.map(d => d.suggestedAppealAngle));
  return Array.from(angles).map((angle, i) => `${i + 1}. ${angle}`).join('\n');
}

/**
 * 替换模板变量
 */
function fillTemplate(
  template: string,
  data: {
    appealDate: string;
    appealPeriod: string;
    totalPatientCount: number;
    totalDiscrepancyCount: number;
    totalDiffAmount: number;
    patientSummaryRows: string;
    discrepancyDetails: string;
    appealReasonSummary: string;
    attributionSummary: string;
    suggestedAppealAngle: string;
  }
): string {
  let result = template;

  result = result.replace(/{{appealDate}}/g, data.appealDate);
  result = result.replace(/{{appealPeriod}}/g, data.appealPeriod);
  result = result.replace(/{{totalPatientCount}}/g, String(data.totalPatientCount));
  result = result.replace(/{{totalDiscrepancyCount}}/g, String(data.totalDiscrepancyCount));
  result = result.replace(/{{totalDiffAmount}}/g, formatCurrency(data.totalDiffAmount));
  result = result.replace(/{{patientSummaryRows}}/g, data.patientSummaryRows);
  result = result.replace(/{{discrepancyDetails}}/g, data.discrepancyDetails);
  result = result.replace(/{{appealReasonSummary}}/g, data.appealReasonSummary);
  result = result.replace(/{{attributionSummary}}/g, data.attributionSummary);
  result = result.replace(/{{suggestedAppealAngle}}/g, data.suggestedAppealAngle);

  return result;
}

/**
 * 生成申诉材料
 */
export function generateAppealLetter(
  discrepancies: ClassifiedDiscrepancy[],
  options: GenerateAppealOptions = {}
): string {
  const {
    groupByPatient = false,
    includeFieldComparison = true,
    organizationName = '【单位名称】',
    contactName = '【联系人姓名】',
    contactPhone = '【联系电话】',
    appealPeriod = '2026年XX月'
  } = options;

  // 获取模板路径
  const templatePath = options.templatePath ||
    path.join(process.cwd(), 'templates', 'appeal-template.md');

  const template = readTemplate(templatePath);

  // 计算汇总数据
  const totalDiscrepancyCount = discrepancies.length;
  const totalDiffAmount = discrepancies.reduce((sum, d) => sum + Math.max(0, d.diffAmount), 0);

  // 生成当前日期
  const now = new Date();
  const appealDate = `${now.getFullYear()}年${now.getMonth() + 1}月${now.getDate()}日`;

  // 生成病历分组和汇总行
  const patientGroups = groupByPatient ? groupDiscrepanciesByPatient(discrepancies) : [{ patientId: '统一', discrepancies, totalDiffAmount }];
  const patientSummaryRows = generatePatientSummaryRows(patientGroups);

  // 生成逐条差异详情
  const discrepancyDetailsParts: string[] = [];
  let globalIndex = 1;

  for (const group of patientGroups) {
    if (groupByPatient) {
      discrepancyDetailsParts.push(`#### 病历号：${group.patientId}（共 ${group.discrepancies.length} 条差异）`);
      discrepancyDetailsParts.push('');
    }

    for (const discrepancy of group.discrepancies) {
      discrepancyDetailsParts.push(generateDiscrepancyDetail(globalIndex, discrepancy, includeFieldComparison));
      globalIndex++;
    }
  }

  const discrepancyDetails = discrepancyDetailsParts.join('\n');

  // 生成申诉理由汇总
  const appealReasonSummary = generateAppealReasonSummary(discrepancies);
  const attributionSummary = generateAttributionSummary(discrepancies);
  const suggestedAppealAngle = generateSuggestedAppealAngleSummary(discrepancies);

  // 填充模板
  const result = fillTemplate(template, {
    appealDate,
    appealPeriod,
    totalPatientCount: patientGroups.length,
    totalDiscrepancyCount,
    totalDiffAmount,
    patientSummaryRows,
    discrepancyDetails,
    appealReasonSummary,
    attributionSummary,
    suggestedAppealAngle
  });

  return result;
}

/**
 * 批量生成申诉材料（每个病历号一份）
 */
export function generateBatchAppealLetters(
  discrepancies: ClassifiedDiscrepancy[],
  options: GenerateAppealOptions = {}
): Map<string, string> {
  const groups = groupDiscrepanciesByPatient(discrepancies);
  const result = new Map<string, string>();

  for (const group of groups) {
    const appealLetter = generateAppealLetter(group.discrepancies, {
      ...options,
      groupByPatient: false // 关闭组内再次分组
    });
    result.set(group.patientId, appealLetter);
  }

  return result;
}

/**
 * 将申诉材料保存到文件
 */
export async function saveAppealLetter(
  content: string,
  outputPath: string
): Promise<void> {
  const dir = path.dirname(outputPath);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  fs.writeFileSync(outputPath, content, 'utf-8');
}

/**
 * 批量HTML导出选项
 */
export interface BatchHtmlOptions {
  /** 单位名称 */
  organizationName?: string;
  /** 是否包含字段对照表 */
  includeFieldComparison?: boolean;
  /** CSS样式（可选，传递自定义样式） */
  customCss?: string;
}

/**
 * 生成批量申诉HTML（打印友好）
 * 一个HTML文件含多个 <section>（按病历号分隔），每个section含该病历号所有差异的申诉详情
 */
export function generateBatchAppealHtml(
  discrepancies: ClassifiedDiscrepancy[],
  options: BatchHtmlOptions = {}
): string {
  const {
    organizationName = '【单位名称】',
    includeFieldComparison = true
  } = options;

  // 按病历号分组
  const patientGroups = groupDiscrepanciesByPatient(discrepancies);
  const totalDiffAmount = discrepancies.reduce((sum, d) => sum + Math.max(0, d.diffAmount), 0);

  // 生成日期
  const now = new Date();
  const appealDate = `${now.getFullYear()}年${now.getMonth() + 1}月${now.getDate()}日`;

  // HTML头部
  const htmlParts: string[] = [];
  htmlParts.push(`<!DOCTYPE html>
<html lang="zh-CN">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>申诉材料批量导出 - ${appealDate}</title>
  <style>
    * {
      margin: 0;
      padding: 0;
      box-sizing: border-box;
    }
    body {
      font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', 'Microsoft YaHei', sans-serif;
      font-size: 14px;
      line-height: 1.6;
      color: #333;
      background: #fff;
    }
    .page-break { page-break-after: always; }
    section { padding: 20px 30px; }
    h1 {
      text-align: center;
      font-size: 20px;
      color: #1a73e8;
      margin-bottom: 10px;
      padding-bottom: 10px;
      border-bottom: 2px solid #1a73e8;
    }
    .header-info {
      text-align: center;
      color: #666;
      font-size: 12px;
      margin-bottom: 20px;
    }
    .section-title {
      font-size: 16px;
      color: #1a73e8;
      background: #f0f4f8;
      padding: 8px 12px;
      border-left: 4px solid #1a73e8;
      margin: 20px 0 10px 0;
    }
    table {
      width: 100%;
      border-collapse: collapse;
      margin: 10px 0;
      font-size: 13px;
    }
    th, td {
      border: 1px solid #ddd;
      padding: 8px 10px;
      text-align: left;
    }
    th {
      background: #1a73e8;
      color: white;
      font-weight: 500;
    }
    tr:nth-child(even) { background: #f9f9f9; }
    tr:hover { background: #f0f4f8; }
    .patient-summary {
      margin: 15px 0;
      padding: 12px;
      background: #e8f0fe;
      border-radius: 4px;
    }
    .patient-summary strong { color: #1a73e8; }
    .discrepancy-item {
      margin: 15px 0;
      padding: 12px;
      border: 1px solid #ddd;
      border-radius: 4px;
      background: #fff;
    }
    .discrepancy-item h4 {
      color: #333;
      margin-bottom: 8px;
      font-size: 14px;
    }
    .discrepancy-item .meta {
      display: flex;
      flex-wrap: wrap;
      gap: 15px;
      font-size: 12px;
      color: #666;
    }
    .discrepancy-item .amount {
      color: #ea4335;
      font-weight: bold;
    }
    .attribution-tag {
      display: inline-block;
      padding: 2px 8px;
      background: #1a73e8;
      color: white;
      border-radius: 3px;
      font-size: 11px;
      margin-left: 10px;
    }
    .field-compare {
      margin-top: 10px;
      font-size: 12px;
      color: #555;
    }
    .footer {
      text-align: center;
      padding: 20px;
      color: #999;
      font-size: 11px;
      border-top: 1px solid #ddd;
      margin-top: 30px;
    }
    @media print {
      body { font-size: 12px; }
      .page-break { page-break-after: always; }
      section { padding: 15px; }
      h1 { font-size: 18px; }
    }
  </style>
</head>
<body>
  <h1>医保差异申诉材料</h1>
  <div class="header-info">
    <p>生成日期: ${appealDate} | 单位: ${organizationName} | 差异总条数: ${discrepancies.length} | 差异总金额: ¥${totalDiffAmount.toFixed(2)}</p>
  </div>
`);

  // 汇总统计section
  htmlParts.push(`
  <section>
    <div class="section-title">一、汇总统计</div>
    <table>
      <tr>
        <th>序号</th>
        <th>病历号</th>
        <th>患者姓名</th>
        <th>科室</th>
        <th>差异条数</th>
        <th>差异金额</th>
      </tr>
`);
  let patientIndex = 1;
  for (const group of patientGroups) {
    const firstRecord = group.discrepancies[0];
    const department = firstRecord.hisRecord.department || '—';
    htmlParts.push(`      <tr>
        <td>${patientIndex}</td>
        <td>${group.patientId}</td>
        <td>【患者姓名】</td>
        <td>${department}</td>
        <td>${group.discrepancies.length}</td>
        <td>¥${group.totalDiffAmount.toFixed(2)}</td>
      </tr>
`);
    patientIndex++;
  }
  htmlParts.push(`    </table>
  </section>
`);

  // 按病历号生成详情section
  let globalIndex = 1;
  for (const group of patientGroups) {
    // 病历分组section
    htmlParts.push(`
  <section class="page-break">
    <div class="section-title">二、病历号: ${group.patientId}</div>
    <div class="patient-summary">
      <strong>汇总:</strong> 共 ${group.discrepancies.length} 条差异，差异金额合计 ¥${group.totalDiffAmount.toFixed(2)}
    </div>
`);

    // 归因分类汇总
    const categoryCount = new Map<string, number>();
    for (const d of group.discrepancies) {
      categoryCount.set(d.attributionCategoryName, (categoryCount.get(d.attributionCategoryName) || 0) + 1);
    }
    htmlParts.push(`    <div style="margin: 10px 0; font-size: 12px;">
      <strong>归因分布:</strong> `);
    const catParts: string[] = [];
    for (const [cat, cnt] of categoryCount) {
      catParts.push(`${cat} ${cnt}条`);
    }
    htmlParts.push(catParts.join('、 ') + '</div>\n');

    // 逐条差异详情
    htmlParts.push(`    <table>
      <tr>
        <th>#</th>
        <th>项目名称</th>
        <th>项目编码</th>
        <th>差异类型</th>
        <th>HIS金额</th>
        <th>认定金额</th>
        <th>差异金额</th>
        <th>归因分类</th>
      </tr>
`);

    for (const discrepancy of group.discrepancies) {
      htmlParts.push(`      <tr>
        <td>${globalIndex}</td>
        <td>${discrepancy.hisRecord.itemName}</td>
        <td>${discrepancy.hisRecord.itemCode}</td>
        <td>${getDiscrepancyTypeName(discrepancy.discrepancyType)}</td>
        <td>¥${discrepancy.hisAmount.toFixed(2)}</td>
        <td>¥${discrepancy.recognizedAmount.toFixed(2)}</td>
        <td class="amount">¥${Math.abs(discrepancy.diffAmount).toFixed(2)}</td>
        <td><span class="attribution-tag">${discrepancy.attributionCategoryName}</span></td>
      </tr>
`);
      globalIndex++;
    }
    htmlParts.push(`    </table>
`);

    // 详细原因说明
    htmlParts.push(`
    <div style="margin-top: 20px;">
      <div class="section-title" style="background: #f0f4f8; margin: 15px 0 10px 0;">三、详细原因说明</div>
`);
    globalIndex = globalIndex - group.discrepancies.length; // 重置回起始索引
    for (const discrepancy of group.discrepancies) {
      htmlParts.push(`
      <div class="discrepancy-item">
        <h4>${globalIndex}. ${discrepancy.hisRecord.itemName}（${discrepancy.hisRecord.itemCode}）<span class="attribution-tag">${discrepancy.attributionCategoryName}</span></h4>
        <div class="meta">
          <span><strong>病历号:</strong> ${discrepancy.hisRecord.patientId}</span>
          <span><strong>HIS金额:</strong> ¥${discrepancy.hisAmount.toFixed(2)}</span>
          <span><strong>认定金额:</strong> ¥${discrepancy.recognizedAmount.toFixed(2)}</span>
          <span><strong>差异:</strong> <span class="amount">¥${Math.abs(discrepancy.diffAmount).toFixed(2)}</span></span>
        </div>
        <div style="margin-top: 8px;">
          <p><strong>原因说明:</strong> ${discrepancy.filledReasonTemplate}</p>
          <p style="margin-top: 4px;"><strong>建议申诉角度:</strong> ${discrepancy.suggestedAppealAngle}</p>
        </div>
`);
      if (includeFieldComparison && discrepancy.insuranceRecord) {
        htmlParts.push(`
        <div class="field-compare">
          <strong>字段对照:</strong>
          <table style="margin-top: 5px;">
            <tr><td>病历号</td><td>${discrepancy.hisRecord.patientId}</td><td>${discrepancy.insuranceRecord?.patientId || '—'}</td></tr>
            <tr><td>项目编码</td><td>${discrepancy.hisRecord.itemCode}</td><td>${discrepancy.insuranceRecord?.itemCode || '—'}</td></tr>
            <tr><td>项目名称</td><td>${discrepancy.hisRecord.itemName}</td><td>${discrepancy.insuranceRecord?.itemName || '—'}</td></tr>
            <tr><td>金额</td><td>¥${discrepancy.hisAmount.toFixed(2)}</td><td>¥${discrepancy.insuranceRecord?.recognizedAmount.toFixed(2) || '—'}</td></tr>
            <tr><td>扣除原因</td><td>—</td><td>${discrepancy.insuranceRecord?.rejectionCode || '—'}</td></tr>
          </table>
        </div>
`);
      }
      htmlParts.push(`      </div>
`);
      globalIndex++;
    }
    htmlParts.push(`    </div>
  </section>
`);
  }

  // 页脚
  htmlParts.push(`
  <div class="footer">
    <p>本申诉材料为系统生成初稿，需人工核实后提交 | 医保差异归因申诉生成器 v1.0.0</p>
    <p>生成时间: ${appealDate}</p>
  </div>
</body>
</html>`);

  return htmlParts.join('\n');
}
