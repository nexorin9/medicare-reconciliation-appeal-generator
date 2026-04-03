/**
 * CSV Data Parser Module
 * 负责解析 HIS 结算数据和医保平台回传数据
 * 支持流式解析优化大批量数据处理性能
 */

import * as fs from 'fs';
import { parse } from 'csv-parse';
import { createReadStream } from 'fs';
import { PerformanceTimer } from './performance';

/**
 * 标准字段名定义
 */
export const STANDARD_HIS_FIELDS = {
  patientId: '病历号',
  itemCode: '项目编码',
  itemName: '项目名称',
  quantity: '数量',
  amount: '金额',
  insuranceCategory: '医保分类',
  department: '科室',
  inpatientDays: '住院天数',
  admissionDate: '入院日期',
  dischargeDate: '出院日期'
} as const;

export const STANDARD_INSURANCE_FIELDS = {
  patientId: '病历号',
  itemCode: '项目编码',
  itemName: '项目名称',
  recognizedQuantity: '认定数量',
  recognizedAmount: '认定金额',
  auditStatus: '审核状态',
  rejectionCode: '扣除原因代码',
  deductedAmount: '扣除金额',
  remarks: '备注'
} as const;

/**
 * 字段映射配置
 */
export interface FieldMap {
  // HIS 字段映射: 别名 -> 标准字段名
  hisFieldMap?: Record<string, string>;
  // 医保字段映射: 别名 -> 标准字段名
  insuranceFieldMap?: Record<string, string>;
}

/**
 * HIS 结算记录
 */
export interface HisSettlementRecord {
  patientId: string;        // 病历号
  itemCode: string;         // 项目编码
  itemName: string;          // 项目名称
  quantity: number;          // 数量
  amount: number;            // 金额
  insuranceCategory: string;  // 医保分类
  department: string;         // 科室
  inpatientDays: number;      // 住院天数
  admissionDate: string;     // 入院日期
  dischargeDate: string;     // 出院日期
  _rawData?: Record<string, string>; // 原始数据（用于调试）
}

/**
 * 医保平台回传记录
 */
export interface InsuranceReconciliationRecord {
  patientId: string;           // 病历号
  itemCode: string;             // 项目编码
  itemName: string;             // 项目名称
  recognizedQuantity: number;   // 认定数量
  recognizedAmount: number;     // 认定金额
  auditStatus: string;          // 审核状态
  rejectionCode: string;        // 扣除原因代码
  deductedAmount: number;       // 扣除金额
  remarks: string;              // 备注
  _rawData?: Record<string, string>; // 原始数据
}

/**
 * CSV 解析错误
 */
export class CsvParseError extends Error {
  constructor(message: string, public filePath?: string, public cause?: unknown) {
    super(message);
    this.name = 'CsvParseError';
  }
}

/**
 * 创建标准化字段映射（支持别名）
 */
function createFieldStandardizer(
  standardFields: readonly string[],
  customFieldMap?: Record<string, string>
): Record<string, string> {
  const standardizer: Record<string, string> = {};

  // 首先建立标准字段名 -> 自身的映射
  for (const field of standardFields) {
    standardizer[field] = field;
    standardizer[field.toLowerCase()] = field;
  }

  // 添加自定义别名映射
  if (customFieldMap) {
    for (const [alias, standardField] of Object.entries(customFieldMap)) {
      standardizer[alias] = standardField;
      standardizer[alias.toLowerCase()] = standardField;
    }
  }

  return standardizer;
}

/**
 * 标准化字段名
 */
function standardizeFieldName(
  fieldName: string,
  standardizer: Record<string, string>
): string {
  const trimmed = fieldName.trim();
  return standardizer[trimmed] || standardizer[trimmed.toLowerCase()] || trimmed;
}

/**
 * 解析 HIS 结算 CSV（支持流式解析优化大批量数据）
 * @param filePath CSV文件路径
 * @param fieldMap 字段映射配置
 * @param verboseCallback 详细日志回调函数，用于逐条记录输出解析状态
 * @param timer 性能计时器，用于记录解析阶段耗时
 */
export async function parseHisSettlementCsv(
  filePath: string,
  fieldMap?: FieldMap,
  verboseCallback?: (msg: string) => void,
  timer?: PerformanceTimer
): Promise<HisSettlementRecord[]> {
  // 检查文件是否存在
  if (!fs.existsSync(filePath)) {
    throw new CsvParseError(`文件不存在: ${filePath}`, filePath);
  }

  // 创建字段标准化器
  const standardFields = Object.values(STANDARD_HIS_FIELDS);
  const standardizer = createFieldStandardizer(standardFields, fieldMap?.hisFieldMap);

  // 使用流式解析优化大批量数据
  return new Promise((resolve, reject) => {
    const records: HisSettlementRecord[] = [];
    let headers: string[] = [];
    let recordCount = 0;

    const parser = parse({
      columns: (rawHeaders: string[]) => {
        headers = rawHeaders.map(h => standardizeFieldName(h, standardizer));
        return headers;
      },
      skip_empty_lines: true,
      trim: true,
      relaxColumnCount: true
    });

    const stream = createReadStream(filePath, { encoding: 'utf-8' });

    if (timer) timer.start('his_stream_parse');

    stream.pipe(parser)
      .on('data', (raw: Record<string, string>) => {
        recordCount++;
        try {
          const record: HisSettlementRecord = {
            patientId: raw[STANDARD_HIS_FIELDS.patientId] || '',
            itemCode: raw[STANDARD_HIS_FIELDS.itemCode] || '',
            itemName: raw[STANDARD_HIS_FIELDS.itemName] || '',
            quantity: parseFloat(raw[STANDARD_HIS_FIELDS.quantity]) || 0,
            amount: parseFloat(raw[STANDARD_HIS_FIELDS.amount]) || 0,
            insuranceCategory: raw[STANDARD_HIS_FIELDS.insuranceCategory] || '',
            department: raw[STANDARD_HIS_FIELDS.department] || '',
            inpatientDays: parseInt(raw[STANDARD_HIS_FIELDS.inpatientDays], 10) || 0,
            admissionDate: raw[STANDARD_HIS_FIELDS.admissionDate] || '',
            dischargeDate: raw[STANDARD_HIS_FIELDS.dischargeDate] || '',
            _rawData: raw
          };

          // 验证必填字段
          if (!record.patientId || !record.itemCode) {
            if (verboseCallback) {
              verboseCallback(`跳过无效记录（缺少病历号或项目编码）: ${JSON.stringify(raw)}`);
            }
            return;
          }

          // Verbose 日志：逐条记录解析状态
          if (verboseCallback) {
            verboseCallback(`病历号 ${record.patientId}: 解析成功 -> 项目编码=${record.itemCode}, 项目名称=${record.itemName}, 金额=${record.amount}, 数量=${record.quantity}`);
          }

          records.push(record);
        } catch (parseErr) {
          if (verboseCallback) {
            verboseCallback(`解析记录失败: ${parseErr}, 原始数据: ${JSON.stringify(raw)}`);
          }
        }
      })
      .on('error', (err) => {
        if (timer) timer.end('his_stream_parse');
        reject(new CsvParseError(`CSV 解析错误: ${err.message}`, filePath, err));
      })
      .on('end', () => {
        if (timer) timer.end('his_stream_parse');
        if (records.length === 0) {
          reject(new CsvParseError(`没有有效的解析记录: ${filePath}`, filePath));
          return;
        }
        if (verboseCallback) {
          verboseCallback(`HIS解析完成，共 ${records.length} 条记录`);
        }
        resolve(records);
      });
  });
}

/**
 * 解析医保回传 CSV（支持流式解析优化大批量数据）
 * @param filePath CSV文件路径
 * @param fieldMap 字段映射配置
 * @param verboseCallback 详细日志回调函数，用于逐条记录输出解析状态
 * @param timer 性能计时器，用于记录解析阶段耗时
 */
export async function parseInsuranceReconciliationCsv(
  filePath: string,
  fieldMap?: FieldMap,
  verboseCallback?: (msg: string) => void,
  timer?: PerformanceTimer
): Promise<InsuranceReconciliationRecord[]> {
  // 检查文件是否存在
  if (!fs.existsSync(filePath)) {
    throw new CsvParseError(`文件不存在: ${filePath}`, filePath);
  }

  // 创建字段标准化器
  const standardFields = Object.values(STANDARD_INSURANCE_FIELDS);
  const standardizer = createFieldStandardizer(standardFields, fieldMap?.insuranceFieldMap);

  // 使用流式解析优化大批量数据
  return new Promise((resolve, reject) => {
    const records: InsuranceReconciliationRecord[] = [];
    let headers: string[] = [];
    let recordCount = 0;

    const parser = parse({
      columns: (rawHeaders: string[]) => {
        headers = rawHeaders.map(h => standardizeFieldName(h, standardizer));
        return headers;
      },
      skip_empty_lines: true,
      trim: true,
      relaxColumnCount: true
    });

    const stream = createReadStream(filePath, { encoding: 'utf-8' });

    if (timer) timer.start('insurance_stream_parse');

    stream.pipe(parser)
      .on('data', (raw: Record<string, string>) => {
        recordCount++;
        try {
          const record: InsuranceReconciliationRecord = {
            patientId: raw[STANDARD_INSURANCE_FIELDS.patientId] || '',
            itemCode: raw[STANDARD_INSURANCE_FIELDS.itemCode] || '',
            itemName: raw[STANDARD_INSURANCE_FIELDS.itemName] || '',
            recognizedQuantity: parseFloat(raw[STANDARD_INSURANCE_FIELDS.recognizedQuantity]) || 0,
            recognizedAmount: parseFloat(raw[STANDARD_INSURANCE_FIELDS.recognizedAmount]) || 0,
            auditStatus: raw[STANDARD_INSURANCE_FIELDS.auditStatus] || '',
            rejectionCode: raw[STANDARD_INSURANCE_FIELDS.rejectionCode] || '',
            deductedAmount: parseFloat(raw[STANDARD_INSURANCE_FIELDS.deductedAmount]) || 0,
            remarks: raw[STANDARD_INSURANCE_FIELDS.remarks] || '',
            _rawData: raw
          };

          // 验证必填字段
          if (!record.patientId || !record.itemCode) {
            if (verboseCallback) {
              verboseCallback(`跳过无效记录（缺少病历号或项目编码）: ${JSON.stringify(raw)}`);
            }
            return;
          }

          // Verbose 日志：逐条记录解析状态
          if (verboseCallback) {
            verboseCallback(`病历号 ${record.patientId}: 解析成功 -> 项目编码=${record.itemCode}, 项目名称=${record.itemName}, 认定金额=${record.recognizedAmount}, 扣除原因代码=${record.rejectionCode || '无'}`);
          }

          records.push(record);
        } catch (parseErr) {
          if (verboseCallback) {
            verboseCallback(`解析记录失败: ${parseErr}, 原始数据: ${JSON.stringify(raw)}`);
          }
        }
      })
      .on('error', (err) => {
        if (timer) timer.end('insurance_stream_parse');
        reject(new CsvParseError(`CSV 解析错误: ${err.message}`, filePath, err));
      })
      .on('end', () => {
        if (timer) timer.end('insurance_stream_parse');
        if (records.length === 0) {
          reject(new CsvParseError(`没有有效的解析记录: ${filePath}`, filePath));
          return;
        }
        if (verboseCallback) {
          verboseCallback(`医保解析完成，共 ${records.length} 条记录`);
        }
        resolve(records);
      });
  });
}

/**
 * 从 JSON 文件加载字段映射配置
 */
export async function loadFieldMapFromJson(filePath: string): Promise<FieldMap> {
  if (!fs.existsSync(filePath)) {
    throw new CsvParseError(`字段映射配置文件不存在: ${filePath}`, filePath);
  }

  const content = await fs.promises.readFile(filePath, 'utf-8');
  try {
    const fieldMap = JSON.parse(content) as FieldMap;
    return fieldMap;
  } catch (err) {
    throw new CsvParseError(`字段映射配置文件 JSON 格式错误: ${filePath}`, filePath, err);
  }
}

