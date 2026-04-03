/**
 * 归因分类引擎
 * 负责将检测到的差异自动归因到具体原因类别，辅助生成申诉材料
 */

import * as fs from 'fs';
import * as path from 'path';
import * as yaml from 'js-yaml';
import { Discrepancy, DiscrepancyType } from './discrepancyDetector';
import { AppError, RulesError, ErrorCode } from './errors';

/**
 * 归因类别配置
 */
export interface AttributionCategory {
  id: string;
  name: string;
  description: string;
  reasonTemplate: string;
  typicalIndicators: {
    rejectionCodes?: string[];
    amountPatterns?: AmountPattern[];
    itemNamePatterns?: ItemNamePattern[];
  };
  suggestedAppealAngle: string;
}

/**
 * 金额差异模式
 */
interface AmountPattern {
  recognizedAmountIsZero?: boolean;
  diffAmountEqualsHisAmount?: boolean;
  insuranceCategoryContains?: string[];
  deductedAmountGreaterThanZero?: boolean;
  recognizedAmountLessThanHisAmount?: boolean;
  ratioOfDeductedToHisAmount?: [number, number];
  diffAmountGreaterThanZero?: boolean;
  diffAmountLessThanHisAmount?: boolean;
  ratioOfDiffToHisAmount?: [number, number];
}

/**
 * 项目名称模式
 */
interface ItemNamePattern {
  contains?: string[];
  insuranceCategoryIn?: string[];
}

/**
 * 规则配置
 */
interface AttributionRules {
  attributionCategories: AttributionCategory[];
  matchPriority: MatchPriorityRule[];
}

/**
 * 匹配优先级规则
 */
interface MatchPriorityRule {
  type: string;
  description: string;
}

/**
 * 归因后的差异记录
 */
export interface ClassifiedDiscrepancy extends Discrepancy {
  /** 归因类别ID */
  attributionCategoryId: string;
  /** 归因类别名称 */
  attributionCategoryName: string;
  /** 填充后的原因说明模板 */
  filledReasonTemplate: string;
  /** 建议申诉角度 */
  suggestedAppealAngle: string;
  /** 匹配规则类型 */
  matchedRuleType: string;
}

/**
 * 归因引擎类
 */
export class AttributionEngine {
  private rules: AttributionRules | null = null;
  private categories: Map<string, AttributionCategory> = new Map();

  /**
   * 从 YAML 文件加载归因规则
   */
  loadRules(yamlPath: string): void {
    if (!fs.existsSync(yamlPath)) {
      throw new RulesError(
        `归因规则文件不存在: ${yamlPath}`,
        ErrorCode.RULES_FILE_NOT_FOUND,
        yamlPath
      );
    }

    const content = fs.readFileSync(yamlPath, 'utf-8');
    try {
      const rawRules = yaml.load(content) as AttributionRules;

      if (!rawRules.attributionCategories || !Array.isArray(rawRules.attributionCategories)) {
        throw new RulesError(
          '归因规则文件格式错误：缺少 attributionCategories 数组',
          ErrorCode.RULES_MISSING_CATEGORIES,
          yamlPath
        );
      }

      if (!rawRules.matchPriority || !Array.isArray(rawRules.matchPriority)) {
        throw new RulesError(
          '归因规则文件格式错误：缺少 matchPriority 数组（定义规则匹配优先级）',
          ErrorCode.RULES_MISSING_PRIORITY,
          yamlPath
        );
      }

      this.rules = rawRules;
      this.categories.clear();
      for (const cat of rawRules.attributionCategories) {
        this.categories.set(cat.id, cat);
      }
    } catch (err) {
      if (err instanceof RulesError) {
        throw err;
      }
      if (err instanceof Error) {
        throw new RulesError(
          `归因规则文件解析失败: ${err.message}`,
          ErrorCode.RULES_PARSE_ERROR,
          yamlPath,
          err
        );
      }
      throw new RulesError(
        `归因规则文件解析失败: ${String(err)}`,
        ErrorCode.RULES_PARSE_ERROR,
        yamlPath
      );
    }
  }

  /**
   * 对单个差异进行归因分类
   */
  classify(discrepancy: Discrepancy): ClassifiedDiscrepancy {
    if (!this.rules) {
      throw new AppError(
        '归因规则未加载，请先调用 loadRules()',
        ErrorCode.RULES_NOT_LOADED
      );
    }

    // 获取归因类别
    const matchedCategory = this.findMatchingCategory(discrepancy);

    if (!matchedCategory) {
      // 无法归类，使用 OTHER_MISC 兜底
      const otherCategory = this.categories.get('OTHER_MISC');
      if (!otherCategory) {
        throw new AppError(
          '归因规则中未找到 OTHER_MISC 类别',
          ErrorCode.RULES_CATEGORY_NOT_FOUND,
          { categoryId: 'OTHER_MISC' }
        );
      }

      return this.createClassifiedDiscrepancy(
        discrepancy,
        otherCategory,
        this.fillTemplate(otherCategory.reasonTemplate, discrepancy),
        'fallback'
      );
    }

    const filledReason = this.fillTemplate(matchedCategory.reasonTemplate, discrepancy);

    return this.createClassifiedDiscrepancy(
      discrepancy,
      matchedCategory,
      filledReason,
      this.determineMatchedRuleType(discrepancy, matchedCategory)
    );
  }

  /**
   * 查找匹配的归因类别
   */
  private findMatchingCategory(discrepancy: Discrepancy): AttributionCategory | null {
    if (!this.rules) return null;

    // 按优先级进行匹配
    for (const priorityRule of this.rules.matchPriority) {
      if (priorityRule.type === 'exact_rejection_code') {
        const matched = this.matchByRejectionCode(discrepancy);
        if (matched) return matched;
      } else if (priorityRule.type === 'item_name_pattern') {
        const matched = this.matchByItemNamePattern(discrepancy);
        if (matched) return matched;
      } else if (priorityRule.type === 'amount_pattern') {
        const matched = this.matchByAmountPattern(discrepancy);
        if (matched) return matched;
      }
    }

    return null;
  }

  /**
   * 按扣除原因代码精确匹配
   */
  private matchByRejectionCode(discrepancy: Discrepancy): AttributionCategory | null {
    const rejectionCode = discrepancy.insuranceRecord?.rejectionCode || '';

    if (!rejectionCode) return null;

    for (const category of this.rules!.attributionCategories) {
      const codes = category.typicalIndicators.rejectionCodes || [];
      if (codes.includes(rejectionCode)) {
        return category;
      }
    }

    return null;
  }

  /**
   * 按项目名称+医保分类特征匹配
   */
  private matchByItemNamePattern(discrepancy: Discrepancy): AttributionCategory | null {
    const itemName = discrepancy.hisRecord.itemName;
    const insuranceCategory = discrepancy.hisRecord.insuranceCategory;

    for (const category of this.rules!.attributionCategories) {
      const patterns = category.typicalIndicators.itemNamePatterns || [];
      for (const pattern of patterns) {
        // 检查项目名称包含特征
        if (pattern.contains && pattern.contains.length > 0) {
          const nameMatches = pattern.contains.some(keyword =>
            itemName.includes(keyword)
          );
          if (!nameMatches) continue;
        }

        // 检查医保分类匹配
        if (pattern.insuranceCategoryIn && pattern.insuranceCategoryIn.length > 0) {
          const categoryMatches = pattern.insuranceCategoryIn.some(cat =>
            insuranceCategory.includes(cat)
          );
          if (!categoryMatches) continue;
        }

        // 如果两个条件都指定，必须都满足；如果只指定一个，满足即可
        if ((pattern.contains && pattern.contains.length > 0) ||
            (pattern.insuranceCategoryIn && pattern.insuranceCategoryIn.length > 0)) {
          return category;
        }
      }
    }

    return null;
  }

  /**
   * 按金额差异模式匹配
   */
  private matchByAmountPattern(discrepancy: Discrepancy): AttributionCategory | null {
    const hisAmount = discrepancy.hisAmount;
    const recognizedAmount = discrepancy.recognizedAmount;
    const diffAmount = discrepancy.diffAmount;
    const deductedAmount = discrepancy.insuranceRecord?.deductedAmount || 0;
    const insuranceCategory = discrepancy.hisRecord.insuranceCategory;

    for (const category of this.rules!.attributionCategories) {
      const patterns = category.typicalIndicators.amountPatterns || [];

      for (const pattern of patterns) {
        let matched = true;

        // 检查金额是否为0
        if (pattern.recognizedAmountIsZero !== undefined) {
          const expected = pattern.recognizedAmountIsZero;
          if ((recognizedAmount === 0) !== expected) matched = false;
        }

        // 检查差异金额是否等于HIS金额（全额扣除）
        if (pattern.diffAmountEqualsHisAmount !== undefined && matched) {
          const expected = pattern.diffAmountEqualsHisAmount;
          if ((Math.abs(diffAmount - hisAmount) < 0.01) !== expected) matched = false;
        }

        // 检查医保分类是否包含指定关键词
        if (pattern.insuranceCategoryContains && pattern.insuranceCategoryContains.length > 0 && matched) {
          const categoryMatches = pattern.insuranceCategoryContains.some(cat =>
            insuranceCategory.includes(cat)
          );
          if (!categoryMatches) matched = false;
        }

        // 检查扣除金额是否大于0
        if (pattern.deductedAmountGreaterThanZero !== undefined && matched) {
          if ((deductedAmount > 0) !== pattern.deductedAmountGreaterThanZero) matched = false;
        }

        // 检查认定金额是否小于HIS金额
        if (pattern.recognizedAmountLessThanHisAmount !== undefined && matched) {
          if ((recognizedAmount < hisAmount) !== pattern.recognizedAmountLessThanHisAmount) matched = false;
        }

        // 检查扣除比例范围
        if (pattern.ratioOfDeductedToHisAmount && matched && hisAmount > 0) {
          const ratio = deductedAmount / hisAmount;
          const [min, max] = pattern.ratioOfDeductedToHisAmount;
          if (ratio < min || ratio > max) matched = false;
        }

        // 检查差异金额是否大于0
        if (pattern.diffAmountGreaterThanZero !== undefined && matched) {
          if ((diffAmount > 0) !== pattern.diffAmountGreaterThanZero) matched = false;
        }

        // 检查差异金额是否小于HIS金额
        if (pattern.diffAmountLessThanHisAmount !== undefined && matched) {
          if ((diffAmount < hisAmount) !== pattern.diffAmountLessThanHisAmount) matched = false;
        }

        // 检查差异比例范围
        if (pattern.ratioOfDiffToHisAmount && matched && hisAmount > 0) {
          const ratio = diffAmount / hisAmount;
          const [min, max] = pattern.ratioOfDiffToHisAmount;
          if (ratio < min || ratio > max) matched = false;
        }

        if (matched) return category;
      }
    }

    return null;
  }

  /**
   * 确定匹配规则类型
   */
  private determineMatchedRuleType(
    discrepancy: Discrepancy,
    category: AttributionCategory
  ): string {
    // 首先检查是否通过 rejectionCode 匹配
    const rejectionCode = discrepancy.insuranceRecord?.rejectionCode || '';
    if (rejectionCode && category.typicalIndicators.rejectionCodes?.includes(rejectionCode)) {
      return 'exact_rejection_code';
    }

    // 检查是否通过项目名称模式匹配
    const patterns = category.typicalIndicators.itemNamePatterns || [];
    for (const pattern of patterns) {
      if (pattern.contains && pattern.contains.length > 0) {
        const nameMatches = pattern.contains.some(keyword =>
          discrepancy.hisRecord.itemName.includes(keyword)
        );
        if (nameMatches) return 'item_name_pattern';
      }
    }

    // 检查是否通过金额模式匹配
    if (patterns.length === 0 && category.typicalIndicators.amountPatterns && category.typicalIndicators.amountPatterns.length > 0) {
      return 'amount_pattern';
    }

    return 'fallback';
  }

  /**
   * 填充模板变量
   */
  fillTemplate(template: string, discrepancy: Discrepancy): string {
    const insuranceRecord = discrepancy.insuranceRecord;

    const vars: Record<string, string | number> = {
      itemCode: discrepancy.hisRecord.itemCode,
      itemName: discrepancy.hisRecord.itemName,
      hisAmount: discrepancy.hisAmount,
      recognizedAmount: discrepancy.recognizedAmount,
      diffAmount: Math.abs(discrepancy.diffAmount),
      patientId: discrepancy.hisRecord.patientId,
      department: discrepancy.hisRecord.department,
      insuranceCategory: discrepancy.hisRecord.insuranceCategory,
      rejectionCode: insuranceRecord?.rejectionCode || '',
      hisQuantity: discrepancy.hisQuantity,
      recognizedQuantity: discrepancy.recognizedQuantity,
      diffQuantity: Math.abs(discrepancy.diffQuantity)
    };

    let filled = template;
    for (const [key, value] of Object.entries(vars)) {
      filled = filled.replace(new RegExp(`\\{${key}\\}`, 'g'), String(value));
    }

    // 清理多余的空白
    filled = filled.replace(/\n{3,}/g, '\n\n').trim();

    return filled;
  }

  /**
   * 创建归因后的差异记录
   */
  private createClassifiedDiscrepancy(
    discrepancy: Discrepancy,
    category: AttributionCategory,
    filledReasonTemplate: string,
    matchedRuleType: string
  ): ClassifiedDiscrepancy {
    return {
      // 原始差异字段
      ...discrepancy,
      // 新增归因字段
      attributionCategoryId: category.id,
      attributionCategoryName: category.name,
      filledReasonTemplate,
      suggestedAppealAngle: category.suggestedAppealAngle,
      matchedRuleType
    };
  }

  /**
   * 获取所有可用的归因类别
   */
  getAvailableCategories(): AttributionCategory[] {
    if (!this.rules) return [];
    return this.rules.attributionCategories;
  }

  /**
   * 获取特定归因类别
   */
  getCategory(categoryId: string): AttributionCategory | undefined {
    return this.categories.get(categoryId);
  }
}

/**
 * 创建归因引擎实例并加载规则
 */
export async function createAttributionEngine(
  rulesPath?: string
): Promise<AttributionEngine> {
  const engine = new AttributionEngine();

  const actualPath = rulesPath || path.join(
    process.cwd(),
    'config',
    'attribution-rules.yaml'
  );

  engine.loadRules(actualPath);

  return engine;
}
