/**
 * 日志记录模块
 * 支持日志轮转（按日期）、日志级别、文件输出
 */

import * as fs from 'fs';
import * as path from 'path';

export enum LogLevel {
  INFO = 'INFO',
  WARN = 'WARN',
  ERROR = 'ERROR'
}

export interface LogEntry {
  timestamp: string;
  level: LogLevel;
  message: string;
}

const LOG_DIR = 'logs';
const LOG_FILE_PREFIX = 'app';

/**
 * 获取当天的日志文件路径
 * 格式: logs/app-2026-04-03.log
 */
function getLogFilePath(): string {
  const today = new Date();
  const dateStr = today.toISOString().split('T')[0]; // YYYY-MM-DD
  return path.join(LOG_DIR, `${LOG_FILE_PREFIX}-${dateStr}.log`);
}

/**
 * 格式化时间戳
 * 格式: [2026-04-03 14:30:00]
 */
function formatTimestamp(): string {
  const now = new Date();
  const pad = (n: number) => n.toString().padStart(2, '0');
  return `[${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())} ${pad(now.getHours())}:${pad(now.getMinutes())}:${pad(now.getSeconds())}]`;
}

/**
 * 确保日志目录存在
 */
function ensureLogDir(): void {
  if (!fs.existsSync(LOG_DIR)) {
    fs.mkdirSync(LOG_DIR, { recursive: true });
  }
}

/**
 * 写入日志到文件
 */
function writeToFile(formattedMessage: string): void {
  ensureLogDir();
  const logPath = getLogFilePath();
  fs.appendFileSync(logPath, formattedMessage + '\n', 'utf-8');
}

/**
 * 记录日志（对外接口）
 */
export function log(level: LogLevel, message: string): void {
  const timestamp = formatTimestamp();
  const formattedMessage = `${timestamp} [${level}] ${message}`;

  // 写入文件
  writeToFile(formattedMessage);

  // 根据级别输出到控制台（但不干扰 CLI 彩色输出）
  if (level === LogLevel.ERROR) {
    console.error(formattedMessage);
  } else if (level === LogLevel.WARN) {
    console.warn(formattedMessage);
  } else {
    console.log(formattedMessage);
  }
}

/**
 * 便捷方法：记录 INFO 级别日志
 */
export function info(message: string): void {
  log(LogLevel.INFO, message);
}

/**
 * 便捷方法：记录 WARN 级别日志
 */
export function warn(message: string): void {
  log(LogLevel.WARN, message);
}

/**
 * 便捷方法：记录 ERROR 级别日志
 */
export function error(message: string): void {
  log(LogLevel.ERROR, message);
}

/**
 * 记录结构化日志（用于记录运行参数和处理结果）
 */
export function logRunStart(args: {
  hisFile: string;
  insuranceFile: string;
  outputDir: string;
  format: string;
  rulesFile: string;
  dryRun: boolean;
  verbose: boolean;
}): void {
  info('========== 任务开始 ==========');
  info(`HIS数据: ${args.hisFile}`);
  info(`医保数据: ${args.insuranceFile}`);
  info(`输出目录: ${args.outputDir}`);
  info(`输出格式: ${args.format}`);
  info(`归因规则: ${args.rulesFile}`);
  info(`Dry-run模式: ${args.dryRun ? '是' : '否'}`);
  info(`Verbose模式: ${args.verbose ? '是' : '否'}`);
  info('================================');
}

/**
 * 记录解析结果
 */
export function logParseResults(hisCount: number, insuranceCount: number): void {
  info(`解析完成 - HIS记录: ${hisCount}条, 医保记录: ${insuranceCount}条`);
}

/**
 * 记录差异检测结果
 */
export function logDiscrepancyDetection(discrepancyCount: number, totalDiffAmount: number): void {
  if (discrepancyCount === 0) {
    info('对账一致，未发现差异');
  } else {
    info(`检测完成 - 发现差异: ${discrepancyCount}条, 金额差异总额: ¥${totalDiffAmount.toFixed(2)}`);
  }
}

/**
 * 记录归因分类完成
 */
export function logAttributionComplete(categoryCount: number, categories: Array<{ name: string; count: number }>): void {
  info(`归因完成 - 共 ${categoryCount} 个归因类别`);
  for (const cat of categories.slice(0, 5)) {
    info(`  - ${cat.name}: ${cat.count}条`);
  }
}

/**
 * 记录输出文件生成
 */
export function logOutputGenerated(files: Array<{ type: string; path: string }>): void {
  for (const file of files) {
    info(`生成文件: ${file.type} -> ${file.path}`);
  }
}

/**
 * 记录任务完成
 */
export function logRunComplete(durationMs: number): void {
  info('================================');
  info(`任务完成 - 耗时: ${(durationMs / 1000).toFixed(2)}秒`);
  info('================================');
}

/**
 * 记录错误
 */
export function logError(err: Error): void {
  error(`执行错误: ${err.message}`);
  if (err.stack) {
    error(`堆栈: ${err.stack}`);
  }
}
