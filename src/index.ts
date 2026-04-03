/**
 * medicare-reconciliation-appeal-generator
 * 医保差异归因申诉生成器 - 统一导出入口
 *
 * 其他 TypeScript 项目可导入本模块：
 * import { detectDiscrepancies, AttributionEngine, ... } from 'medicare-reconciliation-appeal-generator';
 */

// ============== errors ==============
export {
  ErrorCode,
  AppError,
  CsvParseError,
  ValidationError,
  RulesError,
  isAppError,
  getErrorDescription,
  formatErrorForLog
} from './errors';

// ============== dataParser ==============
export {
  // 标准字段名
  STANDARD_HIS_FIELDS,
  STANDARD_INSURANCE_FIELDS,
  // 类型
  FieldMap,
  HisSettlementRecord,
  InsuranceReconciliationRecord,
  CsvParseError as DataParserCsvError,
  // 解析函数
  parseHisSettlementCsv,
  parseInsuranceReconciliationCsv,
  loadFieldMapFromJson
} from './dataParser';

// ============== discrepancyDetector ==============
export {
  DiscrepancyType,
  Discrepancy,
  DiscrepancySummary,
  detectDiscrepancies,
  summarizeDiscrepancies
} from './discrepancyDetector';

// ============== attributionEngine ==============
export {
  AttributionCategory,
  ClassifiedDiscrepancy,
  AttributionEngine,
  createAttributionEngine
} from './attributionEngine';

// ============== htmlReportRenderer ==============
export {
  SummaryStats,
  HtmlReportData,
  renderHtmlReport,
  saveHtmlReport,
  generateSummaryStats,
  renderAndSaveHtmlReport
} from './htmlReportRenderer';

// ============== appealGenerator ==============
export {
  GenerateAppealOptions,
  BatchHtmlOptions,
  generateAppealLetter,
  generateBatchAppealLetters,
  saveAppealLetter,
  generateBatchAppealHtml
} from './appealGenerator';

// ============== logger ==============
export {
  LogLevel,
  LogEntry,
  log,
  info,
  warn,
  error,
  logRunStart,
  logParseResults,
  logDiscrepancyDetection,
  logAttributionComplete,
  logOutputGenerated,
  logRunComplete,
  logError
} from './logger';

// ============== performance ==============
export {
  PerformanceMetric,
  PerformanceTimer,
  createPerformanceTimer,
  formatDuration,
  checkPerformanceTarget
} from './performance';
