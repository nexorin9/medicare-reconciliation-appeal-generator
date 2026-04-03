/**
 * dataParser 模块单元测试
 */

const { describe, it } = require('node:test');
const assert = require('node:assert');
const path = require('path');
const {
  parseHisSettlementCsv,
  parseInsuranceReconciliationCsv,
  loadFieldMapFromJson,
  CsvParseError
} = require('../dist/dataParser');

const TEST_DATA_DIR = path.join(__dirname, '..', 'data', 'sample');

describe('dataParser', () => {
  describe('parseHisSettlementCsv', () => {
    it('should parse valid HIS CSV file correctly', async () => {
      const filePath = path.join(TEST_DATA_DIR, 'his_settlement_sample.csv');
      const records = await parseHisSettlementCsv(filePath);

      assert.ok(records.length > 0, 'Should parse at least one record');
      const firstRecord = records[0];
      assert.ok(firstRecord.patientId, 'Should have patientId');
      assert.ok(firstRecord.itemCode, 'Should have itemCode');
      assert.ok(typeof firstRecord.amount === 'number', 'Amount should be a number');
      assert.ok(typeof firstRecord.quantity === 'number', 'Quantity should be a number');
    });

    it('should throw CsvParseError for non-existent file', async () => {
      const filePath = path.join(TEST_DATA_DIR, 'non_existent_file.csv');
      await assert.rejects(
        async () => parseHisSettlementCsv(filePath),
        (err) => {
          assert.ok(err instanceof CsvParseError, 'Should be CsvParseError');
          assert.ok(err.message.includes('不存在'), 'Error message should mention file not found');
          return true;
        }
      );
    });

    it('should throw CsvParseError for empty file', async () => {
      const filePath = path.join(TEST_DATA_DIR, 'empty_test.csv');
      await assert.rejects(
        async () => parseHisSettlementCsv(filePath),
        (err) => {
          assert.ok(err instanceof CsvParseError, 'Should be CsvParseError');
          return true;
        }
      );
    });

    it('should call verboseCallback when provided', async () => {
      const filePath = path.join(TEST_DATA_DIR, 'his_settlement_sample.csv');
      const verboseMessages = [];

      await parseHisSettlementCsv(filePath, undefined, (msg) => {
        verboseMessages.push(msg);
      });

      assert.ok(verboseMessages.length > 0, 'Should have verbose messages');
      assert.ok(verboseMessages[0].includes('病历号'), 'Verbose message should contain patientId');
    });
  });

  describe('parseInsuranceReconciliationCsv', () => {
    it('should parse valid insurance CSV file correctly', async () => {
      const filePath = path.join(TEST_DATA_DIR, 'insurance_reconciliation_sample.csv');
      const records = await parseInsuranceReconciliationCsv(filePath);

      assert.ok(records.length > 0, 'Should parse at least one record');
      const firstRecord = records[0];
      assert.ok(firstRecord.patientId, 'Should have patientId');
      assert.ok(firstRecord.itemCode, 'Should have itemCode');
      assert.ok(typeof firstRecord.recognizedAmount === 'number', 'recognizedAmount should be a number');
    });

    it('should throw CsvParseError for non-existent file', async () => {
      const filePath = path.join(TEST_DATA_DIR, 'non_existent_file.csv');
      await assert.rejects(
        async () => parseInsuranceReconciliationCsv(filePath),
        (err) => {
          assert.ok(err instanceof CsvParseError, 'Should be CsvParseError');
          return true;
        }
      );
    });

    it('should call verboseCallback when provided', async () => {
      const filePath = path.join(TEST_DATA_DIR, 'insurance_reconciliation_sample.csv');
      const verboseMessages = [];

      await parseInsuranceReconciliationCsv(filePath, undefined, (msg) => {
        verboseMessages.push(msg);
      });

      assert.ok(verboseMessages.length > 0, 'Should have verbose messages');
      assert.ok(verboseMessages[0].includes('病历号'), 'Verbose message should contain patientId');
    });
  });

  describe('loadFieldMapFromJson', () => {
    it('should load field map from valid JSON file', async () => {
      const filePath = path.join(TEST_DATA_DIR, 'field-map.example.json');
      const fieldMap = await loadFieldMapFromJson(filePath);

      assert.ok(fieldMap.hisFieldMap, 'Should have hisFieldMap');
      assert.ok(fieldMap.insuranceFieldMap, 'Should have insuranceFieldMap');
    });

    it('should throw CsvParseError for non-existent file', async () => {
      const filePath = path.join(TEST_DATA_DIR, 'non_existent_fieldmap.json');
      await assert.rejects(
        async () => loadFieldMapFromJson(filePath),
        (err) => {
          assert.ok(err instanceof CsvParseError, 'Should be CsvParseError');
          return true;
        }
      );
    });
  });
});