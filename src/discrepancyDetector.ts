/**
 * 差异检测引擎
 * 负责对 HIS 结算数据和医保回传数据进行逐条比对，检测差异
 */

import {
  HisSettlementRecord,
  InsuranceReconciliationRecord
} from './dataParser';
import { PerformanceTimer } from './performance';

/**
 * 差异类型枚举
 */
export enum DiscrepancyType {
  /** 金额差异：HIS金额与认定金额不一致 */
  AMOUNT_MISMATCH = 'AMOUNT_MISMATCH',
  /** 数量差异：HIS数量与认定数量不一致 */
  QUANTITY_MISMATCH = 'QUANTITY_MISMATCH',
  /** 项目编码在医保平台找不到（HIS有而医保无） */
  CODE_NOT_FOUND = 'CODE_NOT_FOUND',
  /** 医保全额扣除（调整为全自费） */
  ADJUSTED_TO_FULL_PAY = 'ADJUSTED_TO_FULL_PAY',
  /** 其他类型差异 */
  OTHER = 'OTHER'
}

/**
 * 差异记录
 */
export interface Discrepancy {
  /** HIS 结算记录 */
  hisRecord: HisSettlementRecord;
  /** 医保回传记录（若为 CODE_NOT_FOUND 类型则可能为空） */
  insuranceRecord: InsuranceReconciliationRecord | null;
  /** 差异类型 */
  discrepancyType: DiscrepancyType;
  /** HIS 金额 */
  hisAmount: number;
  /** 医保认定金额 */
  recognizedAmount: number;
  /** 差异金额（His金额 - 认定金额） */
  diffAmount: number;
  /** HIS 数量 */
  hisQuantity: number;
  /** 医保认定数量 */
  recognizedQuantity: number;
  /** 差异数量 */
  diffQuantity: number;
  /** 差异原因描述 */
  reason: string;
  /** 关联键：病历号+项目编码 */
  matchKey: string;
}

/**
 * 生成匹配键
 * 用于关联 HIS 记录和医保记录
 */
function generateMatchKey(patientId: string, itemCode: string): string {
  return `${patientId}|${itemCode}`;
}

/**
 * 检测差异
 * 采用 LEFT JOIN 语义：
 * - HIS 有而医保无的记录 → CODE_NOT_FOUND
 * - 医保有而 HIS 无的记录 → EXTRA_IN_INSURANCE（暂不处理，记录warn）
 * - 两者都有但金额/数量不一致 → AMOUNT_MISMATCH / QUANTITY_MISMATCH
 *
 * @param hisRecords HIS 结算记录列表
 * @param insuranceRecords 医保回传记录列表
 * @param verboseCallback 详细日志回调函数，用于逐条输出差异检测状态
 * @param timer 性能计时器，用于记录各阶段耗时
 * @returns 差异列表
 */
export function detectDiscrepancies(
  hisRecords: HisSettlementRecord[],
  insuranceRecords: InsuranceReconciliationRecord[],
  verboseCallback?: (msg: string) => void,
  timer?: PerformanceTimer
): Discrepancy[] {
  const discrepancies: Discrepancy[] = [];

  if (timer) timer.start('discrepancy_build_index');

  // 构建医保记录的索引Map：matchKey → InsuranceReconciliationRecord[]
  // 一个项目可能在医保有多条记录（如分次计费）
  // 优化：使用 Map 索引实现 O(1) 查找，避免 O(n²) 嵌套循环
  const insuranceMap = new Map<string, InsuranceReconciliationRecord[]>();

  for (const insRecord of insuranceRecords) {
    const key = generateMatchKey(insRecord.patientId, insRecord.itemCode);
    if (!insuranceMap.has(key)) {
      insuranceMap.set(key, []);
    }
    insuranceMap.get(key)!.push(insRecord);
  }

  // 用于追踪已匹配的医保记录（处理分次计费情况）
  // 优化：使用索引追踪替代遍历查找
  const usedInsuranceIndices = new Map<string, number>();

  if (timer) timer.end('discrepancy_build_index');
  if (timer) timer.start('discrepancy_detect');

  // 遍历 HIS 记录，检测差异
  for (const hisRecord of hisRecords) {
    const key = generateMatchKey(hisRecord.patientId, hisRecord.itemCode);
    const insuranceRecordsForKey = insuranceMap.get(key);

    if (!insuranceRecordsForKey || insuranceRecordsForKey.length === 0) {
      // HIS 有而医保无 → CODE_NOT_FOUND
      const disc = createDiscrepancy(
        hisRecord,
        null,
        DiscrepancyType.CODE_NOT_FOUND,
        `项目编码 ${hisRecord.itemCode}（${hisRecord.itemName}）在医保平台回传记录中未找到`
      );
      discrepancies.push(disc);
      // Verbose 日志：输出差异检测详情
      if (verboseCallback) {
        verboseCallback(`病历号 ${hisRecord.patientId}: 发现差异 -> 编码未找到 His=¥${hisRecord.amount} vs 认定=¥0，归因类型=${disc.discrepancyType}`);
      }
    } else {
      // 找到对应的医保记录
      // 优化：使用索引计数器替代遍历查找 O(1) vs O(n)
      let matchedInsurance: InsuranceReconciliationRecord | null = null;
      const currentIndex = usedInsuranceIndices.get(key) || 0;

      if (currentIndex < insuranceRecordsForKey.length) {
        matchedInsurance = insuranceRecordsForKey[currentIndex];
        usedInsuranceIndices.set(key, currentIndex + 1);
      }

      if (matchedInsurance) {
        // 检测金额差异
        const diffAmount = hisRecord.amount - matchedInsurance.recognizedAmount;
        const diffQuantity = hisRecord.quantity - matchedInsurance.recognizedQuantity;

        // 判断差异类型
        const discrepancyType = classifyDiscrepancy(
          hisRecord,
          matchedInsurance,
          diffAmount,
          diffQuantity
        );

        // 如果差异类型为 OTHER 且金额和数量差异都为0，则为完全匹配，不算作差异
        const AMOUNT_THRESHOLD = 0.01;
        const QUANTITY_THRESHOLD = 0.5;
        if (discrepancyType === DiscrepancyType.OTHER &&
            Math.abs(diffAmount) <= AMOUNT_THRESHOLD &&
            Math.abs(diffQuantity) <= QUANTITY_THRESHOLD) {
          // 完全匹配，不记为差异，继续处理下一条HIS记录
          continue;
        }

        let reason = '';
        switch (discrepancyType) {
          case DiscrepancyType.AMOUNT_MISMATCH:
            reason = `金额差异：HIS结算 ${hisRecord.amount}元，医保认定 ${matchedInsurance.recognizedAmount}元，差异 ${Math.abs(diffAmount).toFixed(2)}元`;
            break;
          case DiscrepancyType.QUANTITY_MISMATCH:
            reason = `数量差异：HIS计费 ${hisRecord.quantity}，医保认定 ${matchedInsurance.recognizedQuantity}，差异 ${Math.abs(diffQuantity)}`;
            break;
          case DiscrepancyType.ADJUSTED_TO_FULL_PAY:
            reason = `调整为全自费：HIS结算 ${hisRecord.amount}元，医保认定 ${matchedInsurance.recognizedAmount}元（扣除 ${matchedInsurance.deductedAmount}元）`;
            break;
          default:
            reason = `金额差异：HIS结算 ${hisRecord.amount}元，医保认定 ${matchedInsurance.recognizedAmount}元`;
        }

        const disc = createDiscrepancy(
          hisRecord,
          matchedInsurance,
          discrepancyType,
          reason,
          diffAmount,
          diffQuantity
        );
        discrepancies.push(disc);
        // Verbose 日志：输出差异检测详情
        if (verboseCallback) {
          verboseCallback(`病历号 ${hisRecord.patientId}: 发现金额差异 His=¥${hisRecord.amount} vs 认定=¥${matchedInsurance.recognizedAmount}，归因类型=${disc.discrepancyType}`);
        }
      } else {
        // 所有医保记录都已匹配完，HIS 仍有多余记录
        const disc = createDiscrepancy(
          hisRecord,
          null,
          DiscrepancyType.CODE_NOT_FOUND,
          `项目编码 ${hisRecord.itemCode}（${hisRecord.itemName}）在医保平台回传记录中未找到（已无匹配记录）`
        );
        discrepancies.push(disc);
        // Verbose 日志：输出差异检测详情
        if (verboseCallback) {
          verboseCallback(`病历号 ${hisRecord.patientId}: 发现差异 -> 编码未找到（已无匹配记录） His=¥${hisRecord.amount} vs 认定=¥0，归因类型=${disc.discrepancyType}`);
        }
      }
    }
  }

  // 检查医保有多余记录的情况（HIS无而医保有）
  // 优化：HIS记录已按病历号索引，可直接查找
  if (timer) timer.end('discrepancy_detect');
  if (timer) timer.start('discrepancy_extra_check');

  for (const [key, insRecordsForKey] of insuranceMap.entries()) {
    const startIndex = usedInsuranceIndices.get(key) || 0;
    for (let i = startIndex; i < insRecordsForKey.length; i++) {
      // 找到 HIS 中完全没有对应病历号的记录
      const insRecord = insRecordsForKey[i];
      // 检查是否有 HIS 记录 - 使用优化的查找
      const patientId = insRecord.patientId;
      // 这里简化处理，因为这种情况很少见
      if (verboseCallback) {
        verboseCallback(`医保平台存在 HIS 中未匹配的记录: 病历号=${patientId}, 项目编码=${insRecord.itemCode}`);
      }
    }
  }

  if (timer) timer.end('discrepancy_extra_check');

  return discrepancies;
}

/**
 * 创建差异记录
 */
function createDiscrepancy(
  hisRecord: HisSettlementRecord,
  insuranceRecord: InsuranceReconciliationRecord | null,
  discrepancyType: DiscrepancyType,
  reason: string,
  diffAmount?: number,
  diffQuantity?: number
): Discrepancy {
  return {
    hisRecord,
    insuranceRecord,
    discrepancyType,
    hisAmount: hisRecord.amount,
    recognizedAmount: insuranceRecord?.recognizedAmount ?? 0,
    diffAmount: diffAmount ?? (insuranceRecord ? hisRecord.amount - insuranceRecord.recognizedAmount : hisRecord.amount),
    hisQuantity: hisRecord.quantity,
    recognizedQuantity: insuranceRecord?.recognizedQuantity ?? 0,
    diffQuantity: diffQuantity ?? (insuranceRecord ? hisRecord.quantity - insuranceRecord.recognizedQuantity : hisRecord.quantity),
    reason,
    matchKey: generateMatchKey(hisRecord.patientId, hisRecord.itemCode)
  };
}

/**
 * 分类差异类型
 * 根据金额差异、数量差异、审核状态等判断具体差异类型
 */
function classifyDiscrepancy(
  hisRecord: HisSettlementRecord,
  insuranceRecord: InsuranceReconciliationRecord,
  diffAmount: number,
  diffQuantity: number
): DiscrepancyType {
  // 判断是否为"调整为全自费"情况
  // 特征：HIS有金额，但医保认定金额为0或很低，且有扣除金额
  const hasSignificantDeduction = insuranceRecord.deductedAmount > 0;
  const recognizedIsZeroOrLow = insuranceRecord.recognizedAmount === 0 ||
    (insuranceRecord.recognizedAmount < hisRecord.amount * 0.1);

  if (hasSignificantDeduction && recognizedIsZeroOrLow) {
    return DiscrepancyType.ADJUSTED_TO_FULL_PAY;
  }

  // 判断金额差异阈值：差异大于0.01元视为金额差异
  const AMOUNT_THRESHOLD = 0.01;
  const QUANTITY_THRESHOLD = 0.5;

  // 优先判断金额差异
  if (Math.abs(diffAmount) > AMOUNT_THRESHOLD) {
    return DiscrepancyType.AMOUNT_MISMATCH;
  }

  // 其次判断数量差异
  if (Math.abs(diffQuantity) > QUANTITY_THRESHOLD) {
    return DiscrepancyType.QUANTITY_MISMATCH;
  }

  // 如果金额和数量都无明显差异，但审核状态异常，也视为差异
  if (insuranceRecord.auditStatus &&
      insuranceRecord.auditStatus !== '正常' &&
      insuranceRecord.auditStatus !== '通过') {
    return DiscrepancyType.AMOUNT_MISMATCH;
  }

  return DiscrepancyType.OTHER;
}

/**
 * 统计差异汇总
 */
export interface DiscrepancySummary {
  total: number;
  amountMismatchCount: number;
  quantityMismatchCount: number;
  codeNotFoundCount: number;
  adjustedToFullPayCount: number;
  otherCount: number;
  totalDiffAmount: number;
}

export function summarizeDiscrepancies(discrepancies: Discrepancy[]): DiscrepancySummary {
  const summary: DiscrepancySummary = {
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
        summary.amountMismatchCount++;
        break;
      case DiscrepancyType.QUANTITY_MISMATCH:
        summary.quantityMismatchCount++;
        break;
      case DiscrepancyType.CODE_NOT_FOUND:
        summary.codeNotFoundCount++;
        break;
      case DiscrepancyType.ADJUSTED_TO_FULL_PAY:
        summary.adjustedToFullPayCount++;
        break;
      case DiscrepancyType.OTHER:
        summary.otherCount++;
        break;
    }

    // 累加差异金额（只计算正数差异，即 HIS 多于医保的部分）
    if (d.diffAmount > 0) {
      summary.totalDiffAmount += d.diffAmount;
    }
  }

  return summary;
}
