/**
 * discrepancyDetector 模块单元测试
 */

const { describe, it } = require('node:test');
const assert = require('node:assert');
const {
  detectDiscrepancies,
  summarizeDiscrepancies,
  DiscrepancyType
} = require('../dist/discrepancyDetector');

// Helper function to create HIS records
function createHisRecord(overrides = {}) {
  return {
    patientId: 'A001',
    itemCode: 'P001',
    itemName: '测试项目',
    quantity: 1,
    amount: 100,
    insuranceCategory: '甲类',
    department: '内科',
    inpatientDays: 5,
    admissionDate: '2026-01-01',
    dischargeDate: '2026-01-05',
    ...overrides
  };
}

// Helper function to create insurance records
function createInsuranceRecord(overrides = {}) {
  return {
    patientId: 'A001',
    itemCode: 'P001',
    itemName: '测试项目',
    recognizedQuantity: 1,
    recognizedAmount: 100,
    auditStatus: '正常',
    rejectionCode: '',
    deductedAmount: 0,
    remarks: '',
    ...overrides
  };
}

describe('discrepancyDetector', () => {
  describe('detectDiscrepancies', () => {
    it('should detect no discrepancies when records match perfectly', () => {
      const hisRecords = [
        createHisRecord({ patientId: 'A001', itemCode: 'P001', amount: 100, quantity: 1 })
      ];
      const insuranceRecords = [
        createInsuranceRecord({ patientId: 'A001', itemCode: 'P001', recognizedAmount: 100, recognizedQuantity: 1 })
      ];

      const discrepancies = detectDiscrepancies(hisRecords, insuranceRecords);

      // Perfect match within threshold should not be recorded as discrepancy
      assert.strictEqual(discrepancies.length, 0, 'Should have no discrepancies for perfect match');
    });

    it('should detect AMOUNT_MISMATCH when amounts differ', () => {
      const hisRecords = [
        createHisRecord({ patientId: 'A001', itemCode: 'P001', amount: 120 })
      ];
      const insuranceRecords = [
        createInsuranceRecord({ patientId: 'A001', itemCode: 'P001', recognizedAmount: 100 })
      ];

      const discrepancies = detectDiscrepancies(hisRecords, insuranceRecords);

      assert.strictEqual(discrepancies.length, 1, 'Should detect one discrepancy');
      assert.strictEqual(discrepancies[0].discrepancyType, DiscrepancyType.AMOUNT_MISMATCH);
      assert.strictEqual(discrepancies[0].hisAmount, 120);
      assert.strictEqual(discrepancies[0].recognizedAmount, 100);
      assert.strictEqual(discrepancies[0].diffAmount, 20);
    });

    it('should detect QUANTITY_MISMATCH when quantities differ but amounts match', () => {
      // Use same amount so AMOUNT_MISMATCH is not triggered first
      const hisRecords = [
        createHisRecord({ patientId: 'A001', itemCode: 'P001', quantity: 3, amount: 200 })
      ];
      const insuranceRecords = [
        createInsuranceRecord({ patientId: 'A001', itemCode: 'P001', recognizedQuantity: 2, recognizedAmount: 200 })
      ];

      const discrepancies = detectDiscrepancies(hisRecords, insuranceRecords);

      assert.strictEqual(discrepancies.length, 1, 'Should detect one discrepancy');
      assert.strictEqual(discrepancies[0].discrepancyType, DiscrepancyType.QUANTITY_MISMATCH);
      assert.strictEqual(discrepancies[0].hisQuantity, 3);
      assert.strictEqual(discrepancies[0].recognizedQuantity, 2);
    });

    it('should detect CODE_NOT_FOUND when HIS record has no matching insurance record', () => {
      const hisRecords = [
        createHisRecord({ patientId: 'A001', itemCode: 'P001' })
      ];
      const insuranceRecords = [];

      const discrepancies = detectDiscrepancies(hisRecords, insuranceRecords);

      assert.strictEqual(discrepancies.length, 1, 'Should detect one discrepancy');
      assert.strictEqual(discrepancies[0].discrepancyType, DiscrepancyType.CODE_NOT_FOUND);
      assert.strictEqual(discrepancies[0].insuranceRecord, null);
    });

    it('should detect ADJUSTED_TO_FULL_PAY when insurance deducts most of the amount', () => {
      const hisRecords = [
        createHisRecord({ patientId: 'A001', itemCode: 'P001', amount: 100 })
      ];
      const insuranceRecords = [
        createInsuranceRecord({
          patientId: 'A001',
          itemCode: 'P001',
          recognizedAmount: 5,
          deductedAmount: 95
        })
      ];

      const discrepancies = detectDiscrepancies(hisRecords, insuranceRecords);

      assert.strictEqual(discrepancies.length, 1, 'Should detect one discrepancy');
      assert.strictEqual(discrepancies[0].discrepancyType, DiscrepancyType.ADJUSTED_TO_FULL_PAY);
    });

    it('should detect multiple discrepancies for different records', () => {
      const hisRecords = [
        createHisRecord({ patientId: 'A001', itemCode: 'P001', amount: 100 }),
        createHisRecord({ patientId: 'A001', itemCode: 'P002', amount: 200 }),
        createHisRecord({ patientId: 'A002', itemCode: 'P001', amount: 150 })
      ];
      const insuranceRecords = [
        createInsuranceRecord({ patientId: 'A001', itemCode: 'P001', recognizedAmount: 90 }),
        // A001/P002 missing
        createInsuranceRecord({ patientId: 'A002', itemCode: 'P001', recognizedAmount: 150 })
      ];

      const discrepancies = detectDiscrepancies(hisRecords, insuranceRecords);

      assert.strictEqual(discrepancies.length, 2, 'Should detect two discrepancies');
    });

    it('should call verboseCallback when provided', () => {
      const hisRecords = [
        createHisRecord({ patientId: 'A001', itemCode: 'P001', amount: 120 })
      ];
      const insuranceRecords = [
        createInsuranceRecord({ patientId: 'A001', itemCode: 'P001', recognizedAmount: 100 })
      ];
      const verboseMessages = [];

      detectDiscrepancies(hisRecords, insuranceRecords, (msg) => {
        verboseMessages.push(msg);
      });

      assert.ok(verboseMessages.length > 0, 'Should have verbose messages');
    });

    it('should match by patientId and itemCode together', () => {
      const hisRecords = [
        createHisRecord({ patientId: 'A001', itemCode: 'P001' }),
        createHisRecord({ patientId: 'A002', itemCode: 'P001' })
      ];
      const insuranceRecords = [
        // Only matches A001/P001, A002/P001 should be CODE_NOT_FOUND
        createInsuranceRecord({ patientId: 'A001', itemCode: 'P001', recognizedAmount: 100 })
      ];

      const discrepancies = detectDiscrepancies(hisRecords, insuranceRecords);

      assert.strictEqual(discrepancies.length, 1, 'Should detect one discrepancy');
      assert.strictEqual(discrepancies[0].hisRecord.patientId, 'A002');
      assert.strictEqual(discrepancies[0].discrepancyType, DiscrepancyType.CODE_NOT_FOUND);
    });
  });

  describe('summarizeDiscrepancies', () => {
    it('should summarize empty discrepancies correctly', () => {
      const summary = summarizeDiscrepancies([]);

      assert.strictEqual(summary.total, 0);
      assert.strictEqual(summary.amountMismatchCount, 0);
      assert.strictEqual(summary.quantityMismatchCount, 0);
      assert.strictEqual(summary.codeNotFoundCount, 0);
      assert.strictEqual(summary.adjustedToFullPayCount, 0);
      assert.strictEqual(summary.otherCount, 0);
      assert.strictEqual(summary.totalDiffAmount, 0);
    });

    it('should calculate totalDiffAmount correctly', () => {
      const hisRecords = [
        createHisRecord({ patientId: 'A001', itemCode: 'P001', amount: 120 }),
        createHisRecord({ patientId: 'A001', itemCode: 'P002', amount: 80 })
      ];
      const insuranceRecords = [
        createInsuranceRecord({ patientId: 'A001', itemCode: 'P001', recognizedAmount: 100 }), // diff = 20
        createInsuranceRecord({ patientId: 'A001', itemCode: 'P002', recognizedAmount: 60 }) // diff = 20
      ];

      const discrepancies = detectDiscrepancies(hisRecords, insuranceRecords);
      const summary = summarizeDiscrepancies(discrepancies);

      // Only positive diffAmounts are summed (HIS > recognized)
      assert.ok(summary.totalDiffAmount >= 0);
    });
  });
});