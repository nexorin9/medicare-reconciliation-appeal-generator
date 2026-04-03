/**
 * HTML 差异报告渲染器
 * 负责将归类后的差异数据渲染为带样式的中文 HTML 报告
 */

import * as fs from 'fs';
import * as path from 'path';
import { ClassifiedDiscrepancy } from './attributionEngine';
import { DiscrepancyType } from './discrepancyDetector';

/**
 * 简单的 Markdown 转 HTML 渲染器
 * 支持：标题、表格、粗体、斜体、列表、换行、水平线、代码块
 */
export function markdownToHtml(markdown: string): string {
  let html = markdown;

  // 处理代码块（必须在其他转换之前）
  html = html.replace(/```(\w*)\n([\s\S]*?)```/g, (_match, _lang, code) => {
    return `<pre><code>${escapeHtml(code.trim())}</code></pre>`;
  });

  // 处理行内代码
  html = html.replace(/`([^`]+)`/g, (_match, code) => {
    return `<code>${escapeHtml(code)}</code>`;
  });

  // 处理标题（从大到小，防止嵌套问题）
  html = html.replace(/^#### (.+)$/gm, '<h4>$1</h4>');
  html = html.replace(/^### (.+)$/gm, '<h5>$1</h5>');
  html = html.replace(/^## (.+)$/gm, '<h6>$1</h6>');
  html = html.replace(/^# (.+)$/gm, '<h7>$1</h7>');

  // 处理粗体和斜体
  html = html.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  html = html.replace(/\*([^*]+)\*/g, '<em>$1</em>');

  // 处理水平线
  html = html.replace(/^---+$/gm, '<hr>');
  html = html.replace(/^\*\*\*+$/gm, '<hr>');

  // 处理无序列表
  html = html.replace(/^- (.+)$/gm, '<li>$1</li>');
  html = html.replace(/(<li>.*<\/li>\n?)+/g, '<ul>$&</ul>');

  // 处理有序列表
  html = html.replace(/^\d+\. (.+)$/gm, '<li>$1</li>');

  // 处理表格（Markdown 表格格式）
  html = convertTablesToHtml(html);

  // 处理换行（两个换行符转为段落，一个换行转为 <br>）
  const lines = html.split('\n');
  const processedLines: string[] = [];
  let inParagraph = false;
  let paragraphContent: string[] = [];

  for (const line of lines) {
    const trimmed = line.trim();
    if (trimmed === '') {
      if (inParagraph && paragraphContent.length > 0) {
        processedLines.push(`<p>${paragraphContent.join('<br>')}</p>`);
        paragraphContent = [];
        inParagraph = false;
      }
      continue;
    }

    // 如果是 HTML 标签开头（不是 <li> 或已处理的块级元素），直接保留
    if (/^<[^li].*>$/.test(trimmed) || /^<[^li]/.test(trimmed)) {
      if (inParagraph && paragraphContent.length > 0) {
        processedLines.push(`<p>${paragraphContent.join('<br>')}</p>`);
        paragraphContent = [];
        inParagraph = false;
      }
      processedLines.push(trimmed);
    } else {
      paragraphContent.push(trimmed);
      inParagraph = true;
    }
  }

  if (paragraphContent.length > 0) {
    processedLines.push(`<p>${paragraphContent.join('<br>')}</p>`);
  }

  html = processedLines.join('\n');

  // 清理空的 <p> 标签
  html = html.replace(/<p><\/p>/g, '');
  html = html.replace(/<p>(<h[1-7]>)/g, '$1');
  html = html.replace(/(<\/h[1-7]>)<\/p>/g, '$1');
  html = html.replace(/<p>(<ul>)/g, '$1');
  html = html.replace(/(<\/ul>)<\/p>/g, '$1');
  html = html.replace(/<p>(<ol>)/g, '$1');
  html = html.replace(/(<\/ol>)<\/p>/g, '$1');
  html = html.replace(/<p>(<pre>)/g, '$1');
  html = html.replace(/(<\/pre>)<\/p>/g, '$1');
  html = html.replace(/<p>(<table>)/g, '$1');
  html = html.replace(/(<\/table>)<\/p>/g, '$1');
  html = html.replace(/<p>(<hr>)<\/p>/g, '$1');
  html = html.replace(/<p>(<blockquote>)/g, '$1');
  html = html.replace(/(<\/blockquote>)<\/p>/g, '$1');

  return html;
}

/**
 * HTML 转义
 */
function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

/**
 * 将 Markdown 表格转换为 HTML
 */
function convertTablesToHtml(text: string): string {
  const tableRegex = /^\|(.+)\|\s*\n\|[-:\s|]+\|\s*\n((?:\|.+\|\s*\n?)+)/gm;

  return text.replace(tableRegex, (_match: string, headerRow: string, bodyRows: string) => {
    // 解析表头
    const headers = headerRow.split('|').map((h: string) => h.trim()).filter((h: string) => h !== '');

    // 解析表体
    const rows = bodyRows.trim().split('\n').map((row: string) => {
      return row.split('|').map((cell: string) => cell.trim()).filter((cell: string) => cell !== '');
    });

    // 生成 HTML 表头
    let html = '<table class="md-table"><thead><tr>';
    for (const header of headers) {
      html += `<th>${header}</th>`;
    }
    html += '</tr></thead>';

    // 生成表体
    html += '<tbody>';
    for (const row of rows) {
      html += '<tr>';
      for (const cell of row) {
        html += `<td>${cell}</td>`;
      }
      html += '</tr>';
    }
    html += '</tbody></table>';

    return html;
  });
}

/**
 * 差异类型中文名称映射
 */
const DISCREPANCY_TYPE_NAMES: Record<string, string> = {
  'AMOUNT_MISMATCH': '金额差异',
  'QUANTITY_MISMATCH': '数量差异',
  'CODE_NOT_FOUND': '编码未找到',
  'ADJUSTED_TO_FULL_PAY': '全额扣除',
  'OTHER': '其他'
};

/**
 * 汇总统计数据
 */
export interface SummaryStats {
  total: number;
  amountMismatchCount: number;
  quantityMismatchCount: number;
  codeNotFoundCount: number;
  adjustedToFullPayCount: number;
  otherCount: number;
  totalDiffAmount: number;
}

/**
 * HTML 报告数据
 */
export interface HtmlReportData {
  summary: SummaryStats;
  discrepancies: ClassifiedDiscrepancy[];
  generatedAt: string;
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
  return DISCREPANCY_TYPE_NAMES[type] || type;
}

/**
 * 生成 SVG 饼图
 */
function generatePieChart(stats: SummaryStats): string {
  const data = [
    { label: '金额差异', count: stats.amountMismatchCount, color: '#e74c3c' },
    { label: '数量差异', count: stats.quantityMismatchCount, color: '#f39c12' },
    { label: '编码未找到', count: stats.codeNotFoundCount, color: '#3498db' },
    { label: '全额扣除', count: stats.adjustedToFullPayCount, color: '#9b59b6' },
    { label: '其他', count: stats.otherCount, color: '#95a5a6' }
  ].filter(d => d.count > 0);

  if (data.length === 0) {
    return '<div class="no-data">无差异数据</div>';
  }

  const total = data.reduce((sum, d) => sum + d.count, 0);
  let cumulativePercent = 0;
  const paths: string[] = [];

  const cx = 100;
  const cy = 100;
  const r = 80;

  for (const item of data) {
    const percent = item.count / total;
    const startAngle = cumulativePercent * 2 * Math.PI - Math.PI / 2;
    const endAngle = (cumulativePercent + percent) * 2 * Math.PI - Math.PI / 2;
    cumulativePercent += percent;

    const x1 = cx + r * Math.cos(startAngle);
    const y1 = cy + r * Math.sin(startAngle);
    const x2 = cx + r * Math.cos(endAngle);
    const y2 = cy + r * Math.sin(endAngle);

    const largeArcFlag = percent > 0.5 ? 1 : 0;

    if (percent === 1) {
      paths.push(`<circle cx="${cx}" cy="${cy}" r="${r}" fill="${item.color}" />`);
    } else {
      paths.push(`<path d="M ${cx} ${cy} L ${x1} ${y1} A ${r} ${r} 0 ${largeArcFlag} 1 ${x2} ${y2} Z" fill="${item.color}" />`);
    }
  }

  const legendItems = data.map(item => {
    const percent = (item.count / total * 100).toFixed(1);
    return `<div class="legend-item"><span class="legend-color" style="background:${item.color}"></span>${item.label}: ${item.count} (${percent}%)</div>`;
  }).join('');

  return `
    <div class="chart-container">
      <svg viewBox="0 0 200 200" class="pie-chart">
        ${paths.join('')}
      </svg>
      <div class="legend">${legendItems}</div>
    </div>
  `;
}

/**
 * 生成 CSS 条形图
 */
function generateBarChart(stats: SummaryStats): string {
  const data = [
    { label: '金额差异', count: stats.amountMismatchCount, color: '#e74c3c' },
    { label: '数量差异', count: stats.quantityMismatchCount, color: '#f39c12' },
    { label: '编码未找到', count: stats.codeNotFoundCount, color: '#3498db' },
    { label: '全额扣除', count: stats.adjustedToFullPayCount, color: '#9b59b6' },
    { label: '其他', count: stats.otherCount, color: '#95a5a6' }
  ];

  const maxCount = Math.max(...data.map(d => d.count), 1);
  const bars = data.map(item => {
    const width = (item.count / maxCount) * 100;
    const percent = stats.total > 0 ? (item.count / stats.total * 100).toFixed(1) : '0';
    return `
      <div class="bar-item">
        <div class="bar-label">${item.label}</div>
        <div class="bar-track">
          <div class="bar-fill" style="width:${width}%;background:${item.color}"></div>
        </div>
        <div class="bar-value">${item.count} (${percent}%)</div>
      </div>
    `;
  }).join('');

  return `<div class="bar-chart">${bars}</div>`;
}

/**
 * 生成申诉草稿内容（Markdown 渲染）
 */
function generateAppealDraftHtml(discrepancy: ClassifiedDiscrepancy): string {
  // 使用 Markdown 格式构建内容
  const lines: string[] = [];

  lines.push(`### ${discrepancy.hisRecord.itemName}（${discrepancy.hisRecord.itemCode}）`);
  lines.push('');
  lines.push(`| 项目 | 内容 |`);
  lines.push(`|------|------|`);
  lines.push(`| 病历号 | ${discrepancy.hisRecord.patientId} |`);
  lines.push(`| 差异类型 | ${getDiscrepancyTypeName(discrepancy.discrepancyType)} |`);
  lines.push(`| HIS 金额 | ¥${formatCurrency(discrepancy.hisAmount)} |`);
  lines.push(`| 医保认定金额 | ¥${formatCurrency(discrepancy.recognizedAmount)} |`);
  lines.push(`| 差异金额 | **¥${formatCurrency(Math.abs(discrepancy.diffAmount))}** |`);

  if (discrepancy.diffQuantity !== 0) {
    lines.push(`| HIS 数量 | ${discrepancy.hisQuantity} |`);
    lines.push(`| 医保认定数量 | ${discrepancy.recognizedQuantity} |`);
    lines.push(`| 差异数量 | ${Math.abs(discrepancy.diffQuantity)} |`);
  }

  lines.push('');
  lines.push(`---`);
  lines.push('');
  lines.push(`**归因分类**: ${discrepancy.attributionCategoryName}`);
  lines.push('');
  lines.push(`**原因说明**: ${discrepancy.filledReasonTemplate}`);
  lines.push('');
  lines.push(`**建议申诉角度**: ${discrepancy.suggestedAppealAngle}`);

  if (discrepancy.insuranceRecord) {
    lines.push('');
    lines.push(`---`);
    lines.push('');
    lines.push(`**字段对照**:`);
    lines.push('');
    lines.push(`| 字段 | HIS 结算数据 | 医保认定数据 |`);
    lines.push(`|------|-------------|-------------|`);
    lines.push(`| 科室 | ${discrepancy.hisRecord.department || '—'} | — |`);
    lines.push(`| 医保分类 | ${discrepancy.hisRecord.insuranceCategory || '—'} | — |`);

    if (discrepancy.insuranceRecord.rejectionCode) {
      lines.push(`| 扣除原因代码 | — | ${discrepancy.insuranceRecord.rejectionCode} |`);
    }
    if (discrepancy.insuranceRecord.auditStatus) {
      lines.push(`| 审核状态 | — | ${discrepancy.insuranceRecord.auditStatus} |`);
    }
    if (discrepancy.insuranceRecord.deductedAmount > 0) {
      lines.push(`| 扣除金额 | — | ¥${formatCurrency(discrepancy.insuranceRecord.deductedAmount)} |`);
    }
    if (discrepancy.insuranceRecord.remarks) {
      lines.push(`| 备注 | — | ${discrepancy.insuranceRecord.remarks} |`);
    }
  }

  const markdown = lines.join('\n');
  return markdownToHtml(markdown);
}

/**
 * 生成完整 HTML 报告
 */
export function renderHtmlReport(data: HtmlReportData): string {
  const { summary, discrepancies, generatedAt } = data;

  const html = `<!DOCTYPE html>
<html lang="zh-CN">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <title>医保差异归因申诉报告</title>
  <style>
    * {
      box-sizing: border-box;
      margin: 0;
      padding: 0;
    }

    body {
      font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', 'PingFang SC', 'Hiragino Sans GB', 'Microsoft YaHei', sans-serif;
      background: #f5f7fa;
      color: #333;
      line-height: 1.6;
      padding: 20px;
    }

    .container {
      max-width: 1200px;
      margin: 0 auto;
    }

    .page-header {
      display: none;
      justify-content: space-between;
      align-items: center;
      padding: 12px 20px;
      background: #f8f9fa;
      border-bottom: 2px solid #1a73e8;
      margin-bottom: 20px;
    }

    .institution {
      font-size: 14px;
      color: #666;
    }

    .report-title {
      font-size: 16px;
      font-weight: 600;
      color: #1a73e8;
    }

    .header {
      background: linear-gradient(135deg, #1a73e8, #0d47a1);
      color: white;
      padding: 30px;
      border-radius: 12px;
      margin-bottom: 24px;
      box-shadow: 0 4px 12px rgba(26, 115, 232, 0.3);
    }

    .header h1 {
      font-size: 28px;
      margin-bottom: 8px;
    }

    .header .subtitle {
      opacity: 0.9;
      font-size: 14px;
    }

    .summary-cards {
      display: grid;
      grid-template-columns: repeat(auto-fit, minmax(200px, 1fr));
      gap: 16px;
      margin-bottom: 24px;
    }

    .card {
      background: white;
      border-radius: 12px;
      padding: 20px;
      box-shadow: 0 2px 8px rgba(0, 0, 0, 0.08);
    }

    .card-title {
      font-size: 14px;
      color: #666;
      margin-bottom: 8px;
    }

    .card-value {
      font-size: 32px;
      font-weight: bold;
      color: #1a73e8;
    }

    .card-value.danger {
      color: #e74c3c;
    }

    .card-value.warning {
      color: #f39c12;
    }

    .card-value.success {
      color: #27ae60;
    }

    .charts-section {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 16px;
      margin-bottom: 24px;
    }

    @media (max-width: 768px) {
      .charts-section {
        grid-template-columns: 1fr;
      }
    }

    .chart-card {
      background: white;
      border-radius: 12px;
      padding: 20px;
      box-shadow: 0 2px 8px rgba(0, 0, 0, 0.08);
    }

    .chart-card h3 {
      font-size: 16px;
      color: #333;
      margin-bottom: 16px;
      padding-bottom: 12px;
      border-bottom: 1px solid #eee;
    }

    .chart-container {
      display: flex;
      align-items: center;
      gap: 20px;
    }

    .pie-chart {
      width: 160px;
      height: 160px;
      flex-shrink: 0;
    }

    .legend {
      display: flex;
      flex-direction: column;
      gap: 8px;
    }

    .legend-item {
      font-size: 13px;
      display: flex;
      align-items: center;
      gap: 8px;
    }

    .legend-color {
      width: 12px;
      height: 12px;
      border-radius: 3px;
      flex-shrink: 0;
    }

    .bar-chart {
      display: flex;
      flex-direction: column;
      gap: 12px;
    }

    .bar-item {
      display: grid;
      grid-template-columns: 80px 1fr 80px;
      align-items: center;
      gap: 10px;
    }

    .bar-label {
      font-size: 13px;
      color: #666;
      text-align: right;
    }

    .bar-track {
      height: 20px;
      background: #f0f0f0;
      border-radius: 4px;
      overflow: hidden;
    }

    .bar-fill {
      height: 100%;
      border-radius: 4px;
      transition: width 0.5s ease;
    }

    .bar-value {
      font-size: 12px;
      color: #999;
    }

    .detail-section {
      background: white;
      border-radius: 12px;
      padding: 20px;
      box-shadow: 0 2px 8px rgba(0, 0, 0, 0.08);
      margin-bottom: 24px;
    }

    .detail-section h3 {
      font-size: 16px;
      color: #333;
      margin-bottom: 16px;
      padding-bottom: 12px;
      border-bottom: 1px solid #eee;
    }

    .table-wrapper {
      overflow-x: auto;
      max-height: 600px;
      overflow-y: auto;
    }

    table {
      width: 100%;
      border-collapse: collapse;
      font-size: 14px;
    }

    thead {
      position: sticky;
      top: 0;
      z-index: 10;
    }

    th {
      background: #e8eff7;
      color: #1a73e8;
      font-weight: 600;
      text-align: left;
      padding: 14px 10px;
      border-bottom: 2px solid #c5d5e8;
      cursor: pointer;
      user-select: none;
      white-space: nowrap;
    }

    th:hover {
      background: #d4e2f2;
    }

    th .sort-icon {
      margin-left: 4px;
      opacity: 0.4;
    }

    th.sorted .sort-icon {
      opacity: 1;
      color: #1a73e8;
    }

    td {
      padding: 12px 10px;
      border-bottom: 1px solid #e8e8e8;
      vertical-align: top;
    }

    tbody tr:nth-child(even) {
      background: #f8fafc;
    }

    tbody tr:nth-child(odd) {
      background: #ffffff;
    }

    tbody tr:hover {
      background: #e8f4fd;
    }

    .type-badge {
      display: inline-block;
      padding: 4px 8px;
      border-radius: 4px;
      font-size: 12px;
      font-weight: 500;
    }

    .type-amount {
      background: #ffebee;
      color: #c62828;
    }

    .type-quantity {
      background: #fff3e0;
      color: #e65100;
    }

    .type-code {
      background: #e3f2fd;
      color: #1565c0;
    }

    .type-full {
      background: #f3e5f5;
      color: #7b1fa2;
    }

    .type-other {
      background: #eceff1;
      color: #546e7a;
    }

    .amount-negative {
      color: #27ae60;
    }

    .amount-positive {
      color: #e74c3c;
    }

    .expand-btn {
      background: #1a73e8;
      color: white;
      border: none;
      padding: 6px 14px;
      border-radius: 4px;
      font-size: 12px;
      cursor: pointer;
      transition: background 0.2s, transform 0.1s;
    }

    .expand-btn:hover {
      background: #1557b0;
      transform: translateY(-1px);
    }

    .expand-btn:active {
      transform: translateY(0);
    }

    .expand-row {
      display: none;
    }

    .expand-row.expanded {
      display: table-row;
      animation: expandRow 0.3s ease-out;
    }

    @keyframes expandRow {
      from {
        opacity: 0;
        transform: translateY(-10px);
      }
      to {
        opacity: 1;
        transform: translateY(0);
      }
    }

    .expand-row td {
      padding: 0;
      background: linear-gradient(to bottom, #f0f7ff, #f8fafc);
    }

    .expand-content {
      padding: 20px;
      max-width: 100%;
      overflow-x: auto;
      animation: fadeIn 0.3s ease-out 0.1s both;
    }

    @keyframes fadeIn {
      from { opacity: 0; }
      to { opacity: 1; }
    }

    .appeal-detail {
      background: white;
      border-radius: 12px;
      padding: 24px;
      margin: 12px;
      border: 1px solid #d4e2f2;
      box-shadow: 0 2px 8px rgba(26, 115, 232, 0.1);
      color: #333;
      font-size: 14px;
      line-height: 1.6;
    }

    /* Markdown 标题样式 */
    .appeal-detail h3,
    .appeal-detail h4,
    .appeal-detail h5,
    .appeal-detail h6,
    .appeal-detail h7 {
      color: #1a73e8;
      margin-top: 16px;
      margin-bottom: 12px;
      font-weight: 600;
    }

    .appeal-detail h3 { font-size: 20px; border-bottom: 2px solid #e8eff7; padding-bottom: 8px; }
    .appeal-detail h4 { font-size: 18px; border-bottom: 1px solid #e8eff7; padding-bottom: 6px; }
    .appeal-detail h5 { font-size: 16px; }
    .appeal-detail h6 { font-size: 15px; color: #555; }
    .appeal-detail h7 { font-size: 14px; color: #666; }

    /* Markdown 表格样式 */
    .appeal-detail table.md-table {
      width: 100%;
      margin: 12px 0;
      border-collapse: collapse;
      font-size: 13px;
    }

    .appeal-detail table.md-table th {
      background: #e8eff7;
      color: #1a73e8;
      font-weight: 600;
      padding: 10px 12px;
      border: 1px solid #c5d5e8;
      text-align: left;
    }

    .appeal-detail table.md-table td {
      padding: 8px 12px;
      border: 1px solid #e0e0e0;
    }

    .appeal-detail table.md-table tr:nth-child(even) {
      background: #f8fafc;
    }

    .appeal-detail table.md-table tr:hover {
      background: #e8f4fd;
    }

    /* 保留原有的 appeal-table 样式用于兼容性 */
    .appeal-detail table.appeal-table {
      width: 100%;
      margin-bottom: 16px;
      font-size: 13px;
    }

    .appeal-detail table.appeal-table td {
      padding: 8px 12px;
      border: 1px solid #e0e0e0;
    }

    .appeal-detail table.appeal-table td:first-child {
      background: #f8f9fa;
      color: #666;
      font-weight: 500;
      width: 140px;
    }

    /* Markdown 列表样式 */
    .appeal-detail ul,
    .appeal-detail ol {
      margin: 10px 0;
      padding-left: 24px;
    }

    .appeal-detail li {
      margin: 4px 0;
    }

    /* Markdown 粗体和强调 */
    .appeal-detail strong {
      color: #1a73e8;
      font-weight: 600;
    }

    .appeal-detail em {
      color: #555;
      font-style: italic;
    }

    /* Markdown 水平线 */
    .appeal-detail hr {
      border: none;
      border-top: 1px solid #e8e8e8;
      margin: 16px 0;
    }

    /* Markdown 代码块 */
    .appeal-detail pre {
      background: #f5f7fa;
      border: 1px solid #e0e0e0;
      border-radius: 4px;
      padding: 12px;
      overflow-x: auto;
      margin: 10px 0;
    }

    .appeal-detail code {
      font-family: 'Courier New', monospace;
      font-size: 13px;
      color: #c7254e;
      background: #f5f7fa;
      padding: 2px 4px;
      border-radius: 3px;
    }

    .appeal-detail pre code {
      padding: 0;
      background: none;
      color: inherit;
    }

    /* 段落样式 */
    .appeal-detail p {
      margin: 10px 0;
    }

    .footer {
      text-align: center;
      color: #888;
      font-size: 12px;
      padding: 24px 20px;
      border-top: 1px solid #e8e8e8;
      margin-top: 20px;
    }

    .footer p {
      margin: 6px 0;
    }

    .footer .disclaimer {
      color: #e74c3c;
      font-size: 11px;
    }

    .no-data {
      text-align: center;
      color: #999;
      padding: 40px;
    }

    @media print {
      body {
        background: white;
        padding: 0;
        font-size: 12px;
      }

      .container {
        max-width: 100%;
      }

      .page-header {
        display: flex;
      }

      .header {
        box-shadow: none;
        -webkit-print-color-adjust: exact;
        print-color-adjust: exact;
        padding: 20px;
        border-radius: 0;
        margin-bottom: 16px;
      }

      .summary-cards {
        grid-template-columns: repeat(4, 1fr);
        gap: 10px;
      }

      .card {
        box-shadow: none;
        border: 1px solid #ddd;
        padding: 12px;
      }

      .card-value {
        font-size: 24px;
      }

      .charts-section {
        grid-template-columns: 1fr 1fr;
        gap: 12px;
        page-break-inside: avoid;
      }

      .chart-card {
        box-shadow: none;
        border: 1px solid #ddd;
        padding: 12px;
        page-break-inside: avoid;
      }

      .detail-section {
        box-shadow: none;
        page-break-before: auto;
        page-break-inside: avoid;
      }

      .table-wrapper {
        max-height: none;
        overflow-x: visible;
      }

      table {
        font-size: 11px;
      }

      th {
        background: #e8eff7 !important;
        -webkit-print-color-adjust: exact;
        print-color-adjust: exact;
      }

      tbody tr:nth-child(even) {
        background: #f8f8f8 !important;
        -webkit-print-color-adjust: exact;
        print-color-adjust: exact;
      }

      tbody tr:nth-child(odd) {
        background: white !important;
      }

      tbody tr:hover {
        background: inherit !important;
      }

      .expand-btn {
        display: none;
      }

      .expand-row {
        display: none !important;
      }

      .appeal-detail {
        box-shadow: none;
        border: 1px solid #ddd;
        margin: 8px 0;
        page-break-inside: avoid;
      }

      .footer {
        position: fixed;
        bottom: 0;
        width: 100%;
        padding: 10px 0;
        border-top: 1px solid #ddd;
      }

      .footer p {
        margin: 4px 0;
      }

      @page {
        margin: 1.5cm;
        size: A4 landscape;
      }
    }

    @media (max-width: 600px) {
      body {
        padding: 10px;
      }

      .header {
        padding: 20px 15px;
      }

      .header h1 {
        font-size: 20px;
      }

      .header .subtitle {
        font-size: 12px;
      }

      .card {
        padding: 14px;
      }

      .card-title {
        font-size: 12px;
      }

      .card-value {
        font-size: 22px;
      }

      .summary-cards {
        grid-template-columns: 1fr 1fr;
        gap: 10px;
      }

      .charts-section {
        grid-template-columns: 1fr;
      }

      .chart-container {
        flex-direction: column;
        align-items: flex-start;
      }

      .pie-chart {
        width: 120px;
        height: 120px;
      }

      .bar-item {
        grid-template-columns: 60px 1fr 60px;
        gap: 6px;
      }

      .bar-label {
        font-size: 11px;
      }

      .detail-section {
        padding: 12px;
      }

      table {
        font-size: 12px;
      }

      th, td {
        padding: 8px 6px;
      }

      .appeal-detail {
        padding: 14px;
        margin: 8px;
      }

      .appeal-table td.label {
        width: 100px;
        font-size: 12px;
      }
    }
  </style>
</head>
<body>
  <div class="container">
    <div class="page-header">
      <div class="institution">【机构名称：________________】</div>
      <div class="report-title">医保差异归因申诉报告</div>
    </div>

    <div class="header">
      <h1>医保差异归因申诉报告</h1>
      <div class="subtitle">生成时间: ${generatedAt}</div>
    </div>

    <div class="summary-cards">
      <div class="card">
        <div class="card-title">差异总条数</div>
        <div class="card-value">${summary.total}</div>
      </div>
      <div class="card">
        <div class="card-title">金额差异总额</div>
        <div class="card-value danger">¥${formatCurrency(summary.totalDiffAmount)}</div>
      </div>
      <div class="card">
        <div class="card-title">全额扣除</div>
        <div class="card-value warning">${summary.adjustedToFullPayCount}</div>
      </div>
      <div class="card">
        <div class="card-title">编码未找到</div>
        <div class="card-value">${summary.codeNotFoundCount}</div>
      </div>
    </div>

    <div class="charts-section">
      <div class="chart-card">
        <h3>差异类型分布（饼图）</h3>
        ${generatePieChart(summary)}
      </div>
      <div class="chart-card">
        <h3>差异类型分布（条形图）</h3>
        ${generateBarChart(summary)}
      </div>
    </div>

    <div class="detail-section">
      <h3>差异明细（共 ${discrepancies.length} 条）</h3>
      <div class="table-wrapper">
        <table id="detailTable">
          <thead>
            <tr>
              <th data-sort="patientId">病历号 <span class="sort-icon">↕</span></th>
              <th data-sort="itemName">项目名称 <span class="sort-icon">↕</span></th>
              <th data-sort="itemCode">项目编码 <span class="sort-icon">↕</span></th>
              <th data-sort="discrepancyType">差异类型 <span class="sort-icon">↕</span></th>
              <th data-sort="hisAmount">HIS金额 <span class="sort-icon">↕</span></th>
              <th data-sort="recognizedAmount">认定金额 <span class="sort-icon">↕</span></th>
              <th data-sort="diffAmount">差异金额 <span class="sort-icon">↕</span></th>
              <th data-sort="attributionCategoryName">归因分类 <span class="sort-icon">↕</span></th>
              <th>操作</th>
            </tr>
          </thead>
          <tbody>
            ${discrepancies.map((d, index) => {
              const typeClass = d.discrepancyType === DiscrepancyType.AMOUNT_MISMATCH ? 'type-amount' :
                               d.discrepancyType === DiscrepancyType.QUANTITY_MISMATCH ? 'type-quantity' :
                               d.discrepancyType === DiscrepancyType.CODE_NOT_FOUND ? 'type-code' :
                               d.discrepancyType === DiscrepancyType.ADJUSTED_TO_FULL_PAY ? 'type-full' : 'type-other';
              const amountClass = d.diffAmount >= 0 ? 'amount-positive' : 'amount-negative';
              return `
                <tr data-index="${index}">
                  <td>${d.hisRecord.patientId}</td>
                  <td>${d.hisRecord.itemName}</td>
                  <td>${d.hisRecord.itemCode}</td>
                  <td><span class="type-badge ${typeClass}">${getDiscrepancyTypeName(d.discrepancyType)}</span></td>
                  <td>¥${formatCurrency(d.hisAmount)}</td>
                  <td>¥${formatCurrency(d.recognizedAmount)}</td>
                  <td class="${amountClass}">¥${formatCurrency(Math.abs(d.diffAmount))}</td>
                  <td>${d.attributionCategoryName}</td>
                  <td><button class="expand-btn" onclick="toggleDetail(${index})">查看详情</button></td>
                </tr>
                <tr class="expand-row" id="detail-${index}">
                  <td colspan="9">
                    <div class="expand-content">
                      ${generateAppealDraftHtml(d)}
                    </div>
                  </td>
                </tr>
              `;
            }).join('')}
          </tbody>
        </table>
      </div>
    </div>

    <div class="footer">
      <p>本报告由 medicare-reconciliation-appeal-generator 自动生成</p>
      <p class="disclaimer">申诉材料为初稿，需人工核实后提交，不承担申诉结果责任</p>
    </div>
  </div>

  <script>
    function toggleDetail(index) {
      const row = document.getElementById('detail-' + index);
      const btn = row.previousElementSibling.querySelector('.expand-btn');
      if (row.classList.contains('expanded')) {
        row.classList.remove('expanded');
        btn.textContent = '查看详情';
      } else {
        row.classList.add('expanded');
        btn.textContent = '收起详情';
      }
    }

    // Simple table sorting
    const table = document.getElementById('detailTable');
    let sortColumn = null;
    let sortDirection = 'asc';

    table.querySelectorAll('th[data-sort]').forEach(th => {
      th.addEventListener('click', () => {
        const column = th.dataset.sort;
        if (sortColumn === column) {
          sortDirection = sortDirection === 'asc' ? 'desc' : 'asc';
        } else {
          sortColumn = column;
          sortDirection = 'asc';
        }

        table.querySelectorAll('th').forEach(h => h.classList.remove('sorted'));
        th.classList.add('sorted');
        th.querySelector('.sort-icon').textContent = sortDirection === 'asc' ? '↑' : '↓';

        sortTable(column, sortDirection);
      });
    });

    function sortTable(column, direction) {
      const tbody = table.querySelector('tbody');
      const rows = Array.from(tbody.querySelectorAll('tr[data-index]'));

      const columnIndex = {
        patientId: 0,
        itemName: 1,
        itemCode: 2,
        discrepancyType: 3,
        hisAmount: 4,
        recognizedAmount: 5,
        diffAmount: 6,
        attributionCategoryName: 7
      }[column];

      rows.sort((a, b) => {
        let aVal = a.cells[columnIndex].textContent.trim();
        let bVal = b.cells[columnIndex].textContent.trim();

        if (column === 'hisAmount' || column === 'recognizedAmount' || column === 'diffAmount') {
          aVal = parseFloat(aVal.replace(/[^0-9.-]/g, '')) || 0;
          bVal = parseFloat(bVal.replace(/[^0-9.-]/g, '')) || 0;
          return direction === 'asc' ? aVal - bVal : bVal - aVal;
        }

        return direction === 'asc' ? aVal.localeCompare(bVal, 'zh-CN') : bVal.localeCompare(aVal, 'zh-CN');
      });

      rows.forEach(row => tbody.appendChild(row));
    }
  </script>
</body>
</html>`;

  return html;
}

/**
 * 保存 HTML 报告到文件
 */
export async function saveHtmlReport(html: string, outputPath: string): Promise<void> {
  const dir = path.dirname(outputPath);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  fs.writeFileSync(outputPath, html, 'utf-8');
}

/**
 * 从差异列表生成汇总统计
 */
export function generateSummaryStats(discrepancies: ClassifiedDiscrepancy[]): SummaryStats {
  const stats: SummaryStats = {
    total: discrepancies.length,
    amountMismatchCount: 0,
    quantityMismatchCount: 0,
    codeNotFoundCount: 0,
    adjustedToFullPayCount: 0,
    otherCount: 0,
    totalDiffAmount: 0
  };

  for (const d of discrepancies) {
    switch (d.discrepancyType) {
      case DiscrepancyType.AMOUNT_MISMATCH:
        stats.amountMismatchCount++;
        break;
      case DiscrepancyType.QUANTITY_MISMATCH:
        stats.quantityMismatchCount++;
        break;
      case DiscrepancyType.CODE_NOT_FOUND:
        stats.codeNotFoundCount++;
        break;
      case DiscrepancyType.ADJUSTED_TO_FULL_PAY:
        stats.adjustedToFullPayCount++;
        break;
      case DiscrepancyType.OTHER:
        stats.otherCount++;
        break;
    }

    if (d.diffAmount > 0) {
      stats.totalDiffAmount += d.diffAmount;
    }
  }

  return stats;
}

/**
 * 渲染并保存 HTML 报告
 */
export async function renderAndSaveHtmlReport(
  discrepancies: ClassifiedDiscrepancy[],
  outputPath: string
): Promise<void> {
  const summary = generateSummaryStats(discrepancies);
  const now = new Date();
  const generatedAt = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')} ${String(now.getHours()).padStart(2, '0')}:${String(now.getMinutes()).padStart(2, '0')}:${String(now.getSeconds()).padStart(2, '0')}`;

  const data: HtmlReportData = {
    summary,
    discrepancies,
    generatedAt
  };

  const html = renderHtmlReport(data);
  await saveHtmlReport(html, outputPath);
}
