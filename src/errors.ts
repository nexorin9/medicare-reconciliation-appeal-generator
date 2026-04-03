/**
 * 统一错误处理模块
 * 提供应用级错误类型，支持错误码和上下文信息
 */

/**
 * 应用错误码枚举
 */
export enum ErrorCode {
  // CSV 解析相关错误 (E1xxx)
  CSV_FILE_NOT_FOUND = 'E1001',
  CSV_EMPTY_FILE = 'E1002',
  CSV_PARSE_ERROR = 'E1003',
  CSV_NO_VALID_RECORDS = 'E1004',
  CSV_MISSING_REQUIRED_FIELDS = 'E1005',

  // 字段映射相关错误 (E2xxx)
  FIELD_MAP_FILE_NOT_FOUND = 'E2001',
  FIELD_MAP_INVALID_FORMAT = 'E2002',

  // 归因规则相关错误 (E3xxx)
  RULES_FILE_NOT_FOUND = 'E3001',
  RULES_PARSE_ERROR = 'E3002',
  RULES_MISSING_CATEGORIES = 'E3003',
  RULES_MISSING_PRIORITY = 'E3004',
  RULES_NOT_LOADED = 'E3005',
  RULES_CATEGORY_NOT_FOUND = 'E3006',

  // 配置相关错误 (E4xxx)
  CONFIG_INVALID = 'E4001',

  // 验证相关错误 (E5xxx)
  VALIDATION_MISSING_REQUIRED = 'E5001',
  VALIDATION_INVALID_FORMAT = 'E5002',

  // 文件输出相关错误 (E6xxx)
  OUTPUT_WRITE_ERROR = 'E6001',

  // 通用错误 (E9xxx)
  UNKNOWN_ERROR = 'E9001'
}

/**
 * 应用错误基类
 * 支持错误码、上下文信息和错误链
 */
export class AppError extends Error {
  public readonly code: ErrorCode;
  public readonly context: Record<string, unknown>;
  public readonly timestamp: Date;
  public readonly cause?: Error;

  constructor(
    message: string,
    code: ErrorCode = ErrorCode.UNKNOWN_ERROR,
    context: Record<string, unknown> = {},
    cause?: Error
  ) {
    super(message);
    this.name = 'AppError';
    this.code = code;
    this.context = context;
    this.timestamp = new Date();
    this.cause = cause;

    // 捕获堆栈信息
    Error.captureStackTrace(this, this.constructor);
  }

  /**
   * 获取格式化的错误信息
   */
  toString(): string {
    return `[${this.code}] ${this.message}`;
  }

  /**
   * 获取上下文字符串
   */
  getContextString(): string {
    if (Object.keys(this.context).length === 0) {
      return '';
    }
    return Object.entries(this.context)
      .map(([key, value]) => `${key}=${JSON.stringify(value)}`)
      .join(', ');
  }
}

/**
 * CSV 解析错误
 */
export class CsvParseError extends AppError {
  constructor(
    message: string,
    filePath?: string,
    cause?: Error
  ) {
    super(
      message,
      ErrorCode.CSV_PARSE_ERROR,
      { filePath },
      cause
    );
    this.name = 'CsvParseError';
  }
}

/**
 * 验证错误
 */
export class ValidationError extends AppError {
  constructor(
    message: string,
    field?: string,
    value?: unknown,
    cause?: Error
  ) {
    super(
      message,
      ErrorCode.VALIDATION_MISSING_REQUIRED,
      { field, value },
      cause
    );
    this.name = 'ValidationError';
  }
}

/**
 * 归因规则错误
 */
export class RulesError extends AppError {
  constructor(
    message: string,
    code: ErrorCode,
    filePath?: string,
    cause?: Error
  ) {
    super(
      message,
      code,
      { filePath },
      cause
    );
    this.name = 'RulesError';
  }
}

/**
 * 判断是否为 AppError 类型
 */
export function isAppError(err: unknown): err is AppError {
  return err instanceof AppError;
}

/**
 * 获取错误的友好描述
 */
export function getErrorDescription(err: unknown): string {
  if (err instanceof AppError) {
    return err.message;
  }
  if (err instanceof Error) {
    return err.message;
  }
  return String(err);
}

/**
 * 格式化错误用于日志输出
 */
export function formatErrorForLog(err: unknown): string {
  if (err instanceof AppError) {
    const contextStr = err.getContextString();
    const causeStr = err.cause ? `, caused by: ${err.cause.message}` : '';
    return `[${err.code}] ${err.message}${contextStr ? ` (${contextStr})` : ''}${causeStr}`;
  }
  if (err instanceof Error) {
    return `${err.name}: ${err.message}`;
  }
  return `Unknown error: ${String(err)}`;
}
