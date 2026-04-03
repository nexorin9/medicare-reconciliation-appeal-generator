/**
 * CLI 主入口
 * 医保差异归因申诉生成器命令行工具
 */

import * as path from 'path';
import {
  parseHisSettlementCsv,
  parseInsuranceReconciliationCsv,
  loadFieldMapFromJson,
  FieldMap
} from './dataParser';
import { detectDiscrepancies, summarizeDiscrepancies, DiscrepancySummary } from './discrepancyDetector';
import { AttributionEngine, ClassifiedDiscrepancy } from './attributionEngine';
import { generateAppealLetter, saveAppealLetter, generateBatchAppealLetters, generateBatchAppealHtml } from './appealGenerator';
import { renderAndSaveHtmlReport, generateSummaryStats } from './htmlReportRenderer';
import chalk from 'chalk';
import cliProgress from 'cli-progress';
import * as fs from 'fs';
import * as fileLogger from './logger';
import { createPerformanceTimer, formatDuration, checkPerformanceTarget, PerformanceTimer } from './performance';

// ============== 类型定义 ==============

interface CliArgs {
  his: string;
  insurance: string;
  output: string;
  format: 'cli' | 'html' | 'both';
  rules: string;
  fieldMap?: string;
  batchOutput?: string;
  dryRun: boolean;
  verbose: boolean;
}

// ============== 彩色输出工具 ==============

let verboseMode = false;

/**
 * 设置 verbose 模式
 */
export function setVerboseMode(mode: boolean): void {
  verboseMode = mode;
}

/**
 * verbose 日志函数，当 verbose 模式开启时输出详细信息
 */
function verboseLog(msg: string): void {
  if (verboseMode) {
    console.log(chalk.gray('[VERBOSE]'), msg);
  }
}

const logger = {
  info: (msg: string) => console.log(chalk.blue('[INFO]'), msg),
  success: (msg: string) => console.log(chalk.green('[SUCCESS]'), msg),
  warn: (msg: string) => console.log(chalk.yellow('[WARN]'), msg),
  error: (msg: string) => console.log(chalk.red('[ERROR]'), msg),
  verbose: verboseLog
};

// ============== 帮助信息 ==============

function showHelp(): void {
  console.log(`
医保差异归因申诉生成器 v1.0.0

用法: npx ts-node src/cli.ts --his <his.csv> --insurance <insurance.csv> [选项]

必填参数:
  --his <path>              HIS结算数据CSV文件路径
  --insurance <path>       医保平台回传对账CSV文件路径

可选参数:
  --output <path>          输出目录路径 (默认: ./output)
  --format <type>          输出格式: cli|html|both (默认: both)
  --rules <path>          归因规则YAML文件路径 (默认: ./config/attribution-rules.yaml)
  --field-map <path>       字段映射JSON文件路径
  --batch-output <path>    批量申诉材料HTML导出路径 (默认: ./output/appeal-batch.html)
  --dry-run                仅解析和检测，不生成申诉材料
  --verbose                显示详细处理日志
  --help                   显示帮助信息

示例:
  npx ts-node src/cli.ts \\
    --his data/sample/his_settlement_sample.csv \\
    --insurance data/sample/insurance_reconciliation_sample.csv \\
    --output ./output \\
    --format both \\
    --batch-output ./output/appeal-batch.html

输出:
  - CLI摘要: 终端彩色输出统计摘要
  - HTML报告: output/report.html (当 --format 为 html 或 both)
  - 申诉材料: templates/generated-appeals/ 目录下的Markdown文件
  - 批量HTML: output/appeal-batch.html (当指定 --batch-output 时)
`);
}

// ============== 环境变量加载 ==============

/**
 * 加载 .env 文件中的环境变量
 * 简单的 dotenv 实现，不依赖外部库
 */
function loadEnv(): void {
  const envPath = path.join(process.cwd(), '.env');
  if (fs.existsSync(envPath)) {
    const content = fs.readFileSync(envPath, 'utf-8');
    const lines = content.split('\n');
    for (const line of lines) {
      const trimmed = line.trim();
      // 跳过空行和注释
      if (!trimmed || trimmed.startsWith('#')) continue;
      const eqIndex = trimmed.indexOf('=');
      if (eqIndex > 0) {
        const key = trimmed.substring(0, eqIndex).trim();
        let value = trimmed.substring(eqIndex + 1).trim();
        // 移除引号
        if ((value.startsWith('"') && value.endsWith('"')) ||
            (value.startsWith("'") && value.endsWith("'"))) {
          value = value.slice(1, -1);
        }
        // 只有在没有设置过该环境变量时才设置
        if (!process.env[key]) {
          process.env[key] = value;
        }
      }
    }
  }
}

/**
 * 获取环境变量值，优先使用命令行参数（已在process.env中设置）
 * 优先级：命令行参数 > 环境变量 > 默认值
 */
function getEnvOrDefault(envKey: string | undefined, defaultValue: string): string {
  return envKey || defaultValue;
}

// ============== 参数解析 ==============

function parseArgs(): CliArgs {
  // 先加载 .env 文件
  loadEnv();

  const args = process.argv.slice(2);

  // 从环境变量读取默认值
  const defaultOutput = process.env.MEDICARE_OUTPUT_DIR || './output';
  const defaultFormat = process.env.MEDICARE_DEFAULT_FORMAT || 'both';
  const defaultRules = process.env.MEDICARE_RULES_PATH || path.join(process.cwd(), 'config', 'attribution-rules.yaml');
  const defaultVerbose = process.env.MEDICARE_VERBOSE === 'true';
  const defaultDryRun = process.env.MEDICARE_DRY_RUN === 'true';

  const result: CliArgs = {
    his: '',
    insurance: '',
    output: defaultOutput,
    format: defaultFormat as 'cli' | 'html' | 'both',
    rules: defaultRules,
    dryRun: defaultDryRun,
    verbose: defaultVerbose
  };

  for (let i = 0; i < args.length; i++) {
    const arg = args[i];

    switch (arg) {
      case '--his':
        result.his = args[++i] || '';
        break;
      case '--insurance':
        result.insurance = args[++i] || '';
        break;
      case '--output':
        result.output = args[++i] || './output';
        break;
      case '--format':
        result.format = (args[++i] || 'both') as 'cli' | 'html' | 'both';
        break;
      case '--rules':
        result.rules = args[++i] || result.rules;
        break;
      case '--field-map':
        result.fieldMap = args[++i];
        break;
      case '--batch-output':
        result.batchOutput = args[++i];
        break;
      case '--dry-run':
        result.dryRun = true;
        break;
      case '--verbose':
        result.verbose = true;
        verboseMode = true;
        break;
      case '--help':
      case '-h':
        showHelp();
        process.exit(0);
      default:
        if (arg.startsWith('--')) {
          logger.warn(`未知参数: ${arg}，已忽略`);
        }
    }
  }

  return result;
}

// ============== 参数校验 ==============

function validateArgs(args: CliArgs): void {
  const errors: string[] = [];

  if (!args.his) {
    errors.push('缺少必填参数: --his <path>');
  } else if (!fs.existsSync(args.his)) {
    errors.push(`HIS数据文件不存在: ${args.his}`);
  }

  if (!args.insurance) {
    errors.push('缺少必填参数: --insurance <path>');
  } else if (!fs.existsSync(args.insurance)) {
    errors.push(`医保回传文件不存在: ${args.insurance}`);
  }

  if (args.rules && !fs.existsSync(args.rules)) {
    errors.push(`归因规则文件不存在: ${args.rules}`);
  }

  if (args.fieldMap && !fs.existsSync(args.fieldMap)) {
    errors.push(`字段映射文件不存在: ${args.fieldMap}`);
  }

  if (errors.length > 0) {
    logger.error('参数校验失败:');
    errors.forEach(err => console.log(`  ${chalk.red('•')} ${err}`));
    console.log();
    console.log(chalk.gray('使用 --help 查看帮助信息'));
    process.exit(1);
  }
}

// ============== 进度条管理 ==============

let progressBar: cliProgress.SingleBar | null = null;

function startProgress(total: number, start?: number): void {
  progressBar = new cliProgress.SingleBar({
    format: '处理进度 |{bar}| {percentage}% | {value}/{total} | {stage}',
    barCompleteChar: '\u2588',
    barIncompleteChar: '\u2591',
    hideCursor: true
  });
  progressBar.start(total, start || 0, { stage: '初始化' });
}

function updateProgress(value: number, stage: string): void {
  if (progressBar) {
    progressBar.update(value, { stage });
  }
}

function stopProgress(): void {
  if (progressBar) {
    progressBar.stop();
    progressBar = null;
  }
}

// ============== 统计摘要输出 ==============

/**
 * 统一差异统计摘要输出函数
 * 输入 ClassifiedDiscrepancy[] 数组，内部计算所有统计信息，输出完整的彩色摘要
 */
function printSummary(discrepancies: ClassifiedDiscrepancy[]): void {
  // 无差异时输出正向反馈
  if (discrepancies.length === 0) {
    console.log();
    console.log(chalk.green.bold('═══════════════════════════════════════════'));
    console.log(chalk.green.bold('           对账一致，未发现差异！'));
    console.log(chalk.green.bold('═══════════════════════════════════════════'));
    console.log();
    console.log(chalk.gray('  所有结算记录与医保回传记录一致。'));
    console.log();
    return;
  }

  // ========== 第一部分：差异类型统计 ==========
  console.log();
  console.log(chalk.bold.underline('═══════════════════════════════════════════'));
  console.log(chalk.bold('              差 异 统 计 摘 要'));
  console.log(chalk.bold.underline('═══════════════════════════════════════════'));
  console.log();

  // 总体统计
  console.log(chalk.white('  差异总条数:    '), chalk.cyan.bold(discrepancies.length));

  // 差异类型分布（ANSI彩色条形图）
  console.log();
  console.log(chalk.white('  差异类型分布:'));

  // 按差异类型统计
  const typeStats = {
    amountMismatchCount: 0,
    quantityMismatchCount: 0,
    codeNotFoundCount: 0,
    adjustedToFullPayCount: 0,
    otherCount: 0
  };

  for (const d of discrepancies) {
    switch (d.discrepancyType) {
      case 'AMOUNT_MISMATCH': typeStats.amountMismatchCount++; break;
      case 'QUANTITY_MISMATCH': typeStats.quantityMismatchCount++; break;
      case 'CODE_NOT_FOUND': typeStats.codeNotFoundCount++; break;
      case 'ADJUSTED_TO_FULL_PAY': typeStats.adjustedToFullPayCount++; break;
      case 'OTHER': typeStats.otherCount++; break;
    }
  }

  const types = [
    { name: '金额差异', count: typeStats.amountMismatchCount, color: 'red' },
    { name: '数量差异', count: typeStats.quantityMismatchCount, color: 'yellow' },
    { name: '编码未找到', count: typeStats.codeNotFoundCount, color: 'blue' },
    { name: '全额扣除', count: typeStats.adjustedToFullPayCount, color: 'magenta' },
    { name: '其他', count: typeStats.otherCount, color: 'gray' }
  ];

  const maxCount = Math.max(...types.map(t => t.count), 1);

  for (const t of types) {
    if (t.count > 0) {
      const barLength = Math.round((t.count / maxCount) * 30);
      const bar = '█'.repeat(barLength);
      const colorFn = (chalk as any)[t.color];
      console.log(`    ${t.name.padEnd(10)} ${colorFn(bar)} ${chalk.white(t.count.toString())}`);
    }
  }

  // 金额统计
  const totalDiffAmount = discrepancies.reduce((sum, d) => sum + Math.max(0, d.diffAmount), 0);
  console.log();
  console.log(chalk.white('  金额差异总额:  '), chalk.red.bold(`¥${totalDiffAmount.toFixed(2)}`));

  // ========== 第二部分：归因分类分布 ==========
  const categoryCount = new Map<string, number>();
  const categoryAmount = new Map<string, number>();

  for (const d of discrepancies) {
    const catName = d.attributionCategoryName;
    categoryCount.set(catName, (categoryCount.get(catName) || 0) + 1);
    categoryAmount.set(catName, (categoryAmount.get(catName) || 0) + Math.max(0, d.diffAmount));
  }

  if (categoryCount.size > 0) {
    console.log();
    console.log(chalk.white('  归因分类分布:'));

    const sorted = Array.from(categoryCount.entries())
      .sort((a, b) => b[1] - a[1]);

    for (const [catName, count] of sorted) {
      const amount = categoryAmount.get(catName) || 0;
      console.log(`    ${chalk.yellow(catName.padEnd(20))} ${count}条  ¥${amount.toFixed(2)}`);
    }
  }

  // ========== 第三部分：金额差异 Top N ==========
  const topN = 3;
  const sortedByAmount = [...discrepancies]
    .filter(d => d.diffAmount > 0)
    .sort((a, b) => b.diffAmount - a.diffAmount)
    .slice(0, topN);

  if (sortedByAmount.length > 0) {
    console.log();
    console.log(chalk.white(`  金额差异 Top ${sortedByAmount.length}:`));

    sortedByAmount.forEach((d, i) => {
      console.log(
        `    ${chalk.red((i + 1).toString())}. ` +
        `${chalk.cyan(d.hisRecord.patientId)} - ${d.hisRecord.itemName} ` +
        chalk.red(`¥${d.diffAmount.toFixed(2)}`)
      );
    });
  }

  // ========== 第四部分：处理建议 ==========
  if (categoryCount.size > 0) {
    const sorted = Array.from(categoryCount.entries())
      .sort((a, b) => b[1] - a[1]);

    const topCategory = sorted[0];

    console.log();
    console.log(chalk.bold('  处理建议:'));
    console.log(chalk.gray(`    ${topCategory[0]} 占比最高（${topCategory[1]}条），`));

    // 根据不同类型给出建议
    if (topCategory[0].includes('药品') || topCategory[0].includes('编码')) {
      console.log(chalk.gray('    建议优先联系信息科补充医保对照表。'));
    } else if (topCategory[0].includes('适应症')) {
      console.log(chalk.gray('    建议核查临床用药适应症是否合规。'));
    } else if (topCategory[0].includes('诊疗')) {
      console.log(chalk.gray('    建议检查诊疗项目计费规范。'));
    } else {
      console.log(chalk.gray('    建议仔细核查该类差异的具体原因。'));
    }
  }

  console.log();
  console.log(chalk.bold.underline('═══════════════════════════════════════════'));
}

// ============== 主流程 ==============

async function main(): Promise<void> {
  const startTime = Date.now();
  const perfTimer = createPerformanceTimer();
  perfTimer.start('total');

  console.log();
  console.log(chalk.bold.blue('╔════════════════════════════════════════════╗'));
  console.log(chalk.bold.blue('║   医保差异归因申诉生成器 v1.0.0            ║'));
  console.log(chalk.bold.blue('╚════════════════════════════════════════════╝'));
  console.log();

  // 解析参数
  const args = parseArgs();

  // 记录任务开始
  fileLogger.logRunStart({
    hisFile: args.his,
    insuranceFile: args.insurance,
    outputDir: args.output,
    format: args.format,
    rulesFile: args.rules,
    dryRun: args.dryRun,
    verbose: args.verbose
  });

  logger.info(`HIS数据: ${args.his}`);
  logger.info(`医保数据: ${args.insurance}`);
  logger.info(`输出目录: ${args.output}`);
  logger.info(`输出格式: ${args.format}`);
  logger.info(`归因规则: ${args.rules}`);
  if (args.dryRun) {
    logger.warn('Dry-run 模式：仅解析和检测，不生成申诉材料');
  }
  console.log();

  // 校验参数
  validateArgs(args);

  try {
    // ========== 阶段1: 加载字段映射 ==========
    updateProgress(1, '加载字段映射');
    let fieldMap: FieldMap | undefined;
    if (args.fieldMap) {
      logger.verbose(`加载字段映射配置: ${args.fieldMap}`);
      fieldMap = await loadFieldMapFromJson(args.fieldMap);
    }

    // ========== 阶段2: 解析CSV数据 ==========
    updateProgress(2, '解析HIS数据');
    logger.info(`读取HIS结算数据: ${args.his}`);
    perfTimer.start('parse_his');
    const hisRecords = await parseHisSettlementCsv(args.his, fieldMap, args.verbose ? verboseLog : undefined, perfTimer);
    const hisParseTime = perfTimer.end('parse_his');
    logger.verbose(`解析完成，共 ${hisRecords.length} 条记录`);
    console.log(chalk.gray(`  - 病历号数量: ${new Set(hisRecords.map(r => r.patientId)).size}`));
    console.log(chalk.gray(`  - 项目数量: ${hisRecords.length}`));
    if (hisParseTime) {
      console.log(chalk.gray(`  - 解析耗时: ${formatDuration(hisParseTime)}`));
    }

    updateProgress(3, '解析医保数据');
    logger.info(`读取医保回传数据: ${args.insurance}`);
    perfTimer.start('parse_insurance');
    const insuranceRecords = await parseInsuranceReconciliationCsv(args.insurance, fieldMap, args.verbose ? verboseLog : undefined, perfTimer);
    const insuranceParseTime = perfTimer.end('parse_insurance');
    logger.verbose(`解析完成，共 ${insuranceRecords.length} 条记录`);
    console.log(chalk.gray(`  - 病历号数量: ${new Set(insuranceRecords.map(r => r.patientId)).size}`));
    console.log(chalk.gray(`  - 项目数量: ${insuranceRecords.length}`));
    if (insuranceParseTime) {
      console.log(chalk.gray(`  - 解析耗时: ${formatDuration(insuranceParseTime)}`));
    }

    // 记录解析结果
    fileLogger.logParseResults(hisRecords.length, insuranceRecords.length);

    // ========== 阶段3: 差异检测 ==========
    updateProgress(4, '检测差异');
    logger.info('正在检测差异...');
    perfTimer.start('detect_discrepancies');
    const discrepancies = detectDiscrepancies(hisRecords, insuranceRecords, args.verbose ? verboseLog : undefined, perfTimer);
    const detectTime = perfTimer.end('detect_discrepancies');
    logger.verbose(`检测完成，发现 ${discrepancies.length} 条差异`);
    if (detectTime) {
      console.log(chalk.gray(`  - 差异检测耗时: ${formatDuration(detectTime)}`));
    }

    // 记录差异检测结果
    const totalDiffAmount = discrepancies.reduce((sum, d) => sum + Math.max(0, d.diffAmount), 0);
    fileLogger.logDiscrepancyDetection(discrepancies.length, totalDiffAmount);

    // 无差异时提前退出（不进行归因和生成）
    if (discrepancies.length === 0) {
      // 使用 ClassifiedDiscrepancy[] 类型的统一摘要函数（会显示"对账一致"消息）
      printSummary([]);  // 传入空数组触发正向反馈
      stopProgress();
      return;
    }

    // Dry-run 模式：跳过申诉材料生成和HTML渲染，但执行完整归因
    if (args.dryRun) {
      // 加载归因规则
      logger.info('正在加载归因规则...');
      const engine = new AttributionEngine();
      engine.loadRules(args.rules);
      logger.info(`归因规则加载完成，共 ${engine.getAvailableCategories().length} 个归因类别`);

      // 执行归因分类（dry-run 模式下仍然需要归因，以便用户看到分类结果）
      logger.info('正在执行差异归因（Dry-run 模式）...');
      const classifiedDiscrepancies: ClassifiedDiscrepancy[] = [];
      for (const d of discrepancies) {
        const classified = engine.classify(d);
        classifiedDiscrepancies.push(classified);
        logger.verbose(`归因: ${d.hisRecord.patientId}/${d.hisRecord.itemCode} → ${classified.attributionCategoryName}`);
      }

      // 显示统一摘要（含归因分类）
      printSummary(classifiedDiscrepancies);

      logger.success('Dry-run 完成，仅解析和归因，未生成申诉材料');
      stopProgress();
      return;
    }

    // ========== 阶段4: 归因分类 ==========
    updateProgress(5, '归因分类');
    logger.info('正在加载归因规则...');
    const engine = new AttributionEngine();
    engine.loadRules(args.rules);
    logger.info(`归因规则加载完成，共 ${engine.getAvailableCategories().length} 个归因类别`);

    logger.info('正在进行差异归因...');
    const classifiedDiscrepancies: ClassifiedDiscrepancy[] = [];
    for (const d of discrepancies) {
      const classified = engine.classify(d);
      classifiedDiscrepancies.push(classified);
      logger.verbose(`归因: ${d.hisRecord.patientId}/${d.hisRecord.itemCode} → ${classified.attributionCategoryName}`);
    }

    // 记录归因完成
    const categoryCount = new Map<string, number>();
    for (const d of classifiedDiscrepancies) {
      categoryCount.set(d.attributionCategoryName, (categoryCount.get(d.attributionCategoryName) || 0) + 1);
    }
    const categoryList = Array.from(categoryCount.entries())
      .sort((a, b) => b[1] - a[1])
      .map(([name, count]) => ({ name, count }));
    fileLogger.logAttributionComplete(categoryList.length, categoryList);

    // 统一的 CLI 彩色摘要输出（包含差异类型分布、归因分类、Top N、处理建议）
    printSummary(classifiedDiscrepancies);

    // ========== 阶段5: 生成输出 ==========
    updateProgress(6, '生成输出文件');

    // 确保输出目录存在
    const outputDir = path.resolve(args.output);
    const appealOutputDir = path.join(process.cwd(), 'templates', 'generated-appeals');
    const generatedFiles: Array<{ type: string; path: string }> = [];

    if (args.format === 'cli' || args.format === 'both') {
      // CLI 格式只需显示摘要，已在上面完成
    }

    if (args.format === 'html' || args.format === 'both') {
      // 生成HTML报告
      const htmlPath = path.join(outputDir, 'report.html');
      logger.info(`生成HTML报告: ${htmlPath}`);
      await renderAndSaveHtmlReport(classifiedDiscrepancies, htmlPath);
      logger.success(`HTML报告已生成: ${htmlPath}`);
      generatedFiles.push({ type: 'HTML报告', path: htmlPath });
    }

    // 生成申诉材料Markdown
    logger.info('生成申诉材料...');

    // 生成单份汇总申诉材料
    const appealContent = generateAppealLetter(classifiedDiscrepancies, {
      groupByPatient: false,
      includeFieldComparison: true
    });
    const singleAppealPath = path.join(appealOutputDir, 'appeal-summary.md');
    await saveAppealLetter(appealContent, singleAppealPath);
    logger.success(`申诉材料（汇总）已生成: ${singleAppealPath}`);
    generatedFiles.push({ type: '申诉材料(汇总)', path: singleAppealPath });

    // 按病历号生成批量申诉材料
    const batchLetters = generateBatchAppealLetters(classifiedDiscrepancies, {
      groupByPatient: true,
      includeFieldComparison: true
    });

    let batchCount = 0;
    for (const [patientId, content] of batchLetters) {
      const patientAppealPath = path.join(appealOutputDir, `appeal-${patientId}.md`);
      await saveAppealLetter(content, patientAppealPath);
      batchCount++;
    }
    logger.success(`批量申诉材料已生成: ${batchCount} 份`);
    generatedFiles.push({ type: `批量申诉材料(${batchCount}份)`, path: appealOutputDir });

    // 批量HTML导出（当指定 --batch-output 时）
    if (args.batchOutput) {
      logger.info(`生成批量申诉材料HTML: ${args.batchOutput}`);
      const batchHtml = generateBatchAppealHtml(classifiedDiscrepancies, {
        includeFieldComparison: true
      });
      await saveAppealLetter(batchHtml, args.batchOutput);
      logger.success(`批量HTML已生成: ${args.batchOutput}`);
      generatedFiles.push({ type: '批量HTML申诉材料', path: args.batchOutput });
    }

    // 记录输出文件生成
    fileLogger.logOutputGenerated(generatedFiles);

    // ========== 完成 ==========
    const durationMs = Date.now() - startTime;
    const totalTime = perfTimer.end('total');

    console.log();
    console.log(chalk.bold.green('╔════════════════════════════════════════════╗'));
    console.log(chalk.bold.green('║          处理完成！                          ║'));
    console.log(chalk.bold.green('╚════════════════════════════════════════════╝'));
    console.log();
    console.log(chalk.white('  输出文件:'));
    console.log(chalk.gray(`    - HTML报告: ${path.join(outputDir, 'report.html')}`));
    console.log(chalk.gray(`    - 申诉材料（汇总）: ${singleAppealPath}`));
    console.log(chalk.gray(`    - 批量申诉材料: ${appealOutputDir}/`));
    if (args.batchOutput) {
      console.log(chalk.cyan(`    - 批量HTML申诉材料: ${args.batchOutput}`));
    }
    console.log();
    console.log(chalk.gray('  申诉材料为初稿，需人工核实后提交。'));

    // 显示性能摘要
    if (totalTime) {
      console.log(chalk.white('\n  性能统计:'));
      const { passed, message } = checkPerformanceTarget(totalTime);
      const perfColor = passed ? chalk.green : chalk.red;
      console.log(`    ${perfColor(message)}`);
      perfTimer.logSummary();
    } else {
      console.log(chalk.gray(`  处理耗时: ${(durationMs / 1000).toFixed(2)}秒`));
    }

    // 记录任务完成
    fileLogger.logRunComplete(durationMs);

    stopProgress();

  } catch (error) {
    stopProgress();

    // 记录错误日志
    if (error instanceof Error) {
      fileLogger.logError(error);
    } else {
      fileLogger.error(`未知错误: ${String(error)}`);
    }

    fileLogger.error('处理过程中发生错误:');

    if (error instanceof Error) {
      console.log();
      console.log(chalk.red(`  ${error.message}`));
      logger.verbose(`堆栈: ${error.stack}`);
    } else {
      console.log();
      console.log(chalk.red(`  ${String(error)}`));
    }

    console.log();
    console.log(chalk.gray('请检查输入文件格式和参数是否正确。'));
    process.exit(1);
  }
}

// 执行主函数
main().catch((error) => {
  console.error(chalk.red('未捕获的异常:'), error);
  process.exit(1);
});
