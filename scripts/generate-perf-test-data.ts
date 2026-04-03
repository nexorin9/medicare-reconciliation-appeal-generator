/**
 * 性能测试数据生成脚本
 * 生成 10000 条 HIS 结算数据和医保回传数据
 */

import * as fs from 'fs';
import * as path from 'path';

interface HisRecord {
  patientId: string;
  itemCode: string;
  itemName: string;
  quantity: number;
  amount: number;
  insuranceCategory: string;
  department: string;
  inpatientDays: number;
  admissionDate: string;
  dischargeDate: string;
}

interface InsuranceRecord {
  patientId: string;
  itemCode: string;
  itemName: string;
  recognizedQuantity: number;
  recognizedAmount: number;
  auditStatus: string;
  rejectionCode: string;
  deductedAmount: number;
  remarks: string;
}

// 科室列表
const departments = ['呼吸内科', '心内科', '消化内科', '感染科', '神经内科', '肾内科', '普外科', '产科', '骨科', '泌尿外科'];

// 医保分类
const insuranceCategories = ['甲类', '乙类', '丙类'];

// 项目类型
const itemTypes = [
  { prefix: 'Y', category: '药品', names: ['注射用头孢呋辛钠', '注射用奥美拉唑钠', '左氧氟沙星注射液', '阿托伐他汀钙片', '阿司匹林肠溶片'] },
  { prefix: 'S', category: '诊疗', names: ['经皮冠状动脉支架置入术', '冠状动脉造影', '胃镜检查', '甲状腺全切术', '血液透析'] },
  { prefix: 'C', category: '材料', names: ['一次性使用输液器', '一次性吸痰管', '一次性导尿包', '冠脉支架', '血液透析器'] },
  { prefix: 'F', category: '服务', names: ['床位费', '护理费', '诊查费', '手术费', '检查费'] }
];

// 扣除原因代码
const rejectionCodes = ['', 'E01', 'E02', 'E03', 'E04', 'E05', 'E11', 'E12', 'E13'];

function randomInt(min: number, max: number): number {
  return Math.floor(Math.random() * (max - min + 1)) + min;
}

function randomFloat(min: number, max: number, decimals: number = 2): number {
  const val = Math.random() * (max - min) + min;
  return parseFloat(val.toFixed(decimals));
}

function randomElement<T>(arr: T[]): T {
  return arr[Math.floor(Math.random() * arr.length)];
}

function generatePatientId(index: number): string {
  return `P${String(index).padStart(6, '0')}`;
}

function generateItemCode(itemType: typeof itemTypes[0], subIndex: number): string {
  return `${itemType.prefix}${String(subIndex).padStart(4, '0')}`;
}

function generateDate(daysAgo: number): string {
  const date = new Date();
  date.setDate(date.getDate() - daysAgo);
  return date.toISOString().split('T')[0];
}

function generateHisRecords(count: number): HisRecord[] {
  const records: HisRecord[] = [];
  let patientIndex = 1;
  let itemIndex = 1;

  for (let i = 0; i < count; i++) {
    // 每5-15条记录为一个患者
    const recordsPerPatient = randomInt(5, 15);
    const patientId = generatePatientId(patientIndex);
    const dept = randomElement(departments);
    const admissionDate = generateDate(randomInt(1, 60));
    const dischargeDate = generateDate(randomInt(0, 5));

    for (let j = 0; j < recordsPerPatient && records.length < count; j++) {
      const itemType = randomElement(itemTypes);
      const itemName = randomElement(itemType.names);
      const itemCode = generateItemCode(itemType, itemIndex);

      // 根据项目类型生成不同范围的金额
      let baseAmount: number;
      let quantity: number;
      switch (itemType.category) {
        case '药品':
          baseAmount = randomFloat(20, 500);
          quantity = randomInt(1, 10);
          break;
        case '诊疗':
          baseAmount = randomFloat(200, 15000);
          quantity = 1;
          break;
        case '材料':
          baseAmount = randomFloat(10, 800);
          quantity = randomInt(1, 5);
          break;
        case '服务':
          baseAmount = randomFloat(50, 2000);
          quantity = randomInt(1, 15);
          break;
        default:
          baseAmount = randomFloat(50, 500);
          quantity = randomInt(1, 5);
      }

      const amount = parseFloat((baseAmount * quantity).toFixed(2));

      records.push({
        patientId,
        itemCode,
        itemName: `${itemName}${itemCode}`,
        quantity,
        amount,
        insuranceCategory: randomElement(insuranceCategories),
        department: dept,
        inpatientDays: randomInt(1, 20),
        admissionDate,
        dischargeDate
      });

      itemIndex++;
    }
    patientIndex++;
  }

  return records;
}

function generateInsuranceRecords(hisRecords: HisRecord[]): InsuranceRecord[] {
  const records: InsuranceRecord[] = [];

  for (const his of hisRecords) {
    // 模拟不同类型的差异
    const rand = Math.random();
    let recognizedAmount = his.amount;
    let recognizedQuantity = his.quantity;
    let auditStatus = '正常';
    let rejectionCode = '';
    let deductedAmount = 0;
    let remarks = '';

    if (rand < 0.15) {
      // 15% 概率：金额差异
      recognizedAmount = parseFloat((his.amount * randomFloat(0.6, 0.95)).toFixed(2));
      deductedAmount = parseFloat((his.amount - recognizedAmount).toFixed(2));
      auditStatus = '部分扣除';
      rejectionCode = randomElement(['E01', 'E02', 'E11']);
      remarks = '医保审核调整';
    } else if (rand < 0.20) {
      // 5% 概率：数量差异
      recognizedQuantity = Math.floor(his.quantity * randomFloat(0.5, 0.9));
      recognizedAmount = parseFloat((his.amount * (recognizedQuantity / his.quantity)).toFixed(2));
      deductedAmount = parseFloat((his.amount - recognizedAmount).toFixed(2));
      auditStatus = '部分扣除';
      rejectionCode = randomElement(['E03', 'E04']);
      remarks = '数量核定调整';
    } else if (rand < 0.25) {
      // 5% 概率：全额扣除
      recognizedAmount = 0;
      recognizedQuantity = his.quantity;
      deductedAmount = his.amount;
      auditStatus = '全额扣除';
      rejectionCode = randomElement(['E05', 'E12']);
      remarks = '不符合医保政策';
    }
    // 55% 概率：正常结算（不做任何修改）

    records.push({
      patientId: his.patientId,
      itemCode: his.itemCode,
      itemName: his.itemName,
      recognizedQuantity,
      recognizedAmount,
      auditStatus,
      rejectionCode,
      deductedAmount,
      remarks
    });
  }

  // 打乱顺序，模拟医保平台返回的无序数据
  for (let i = records.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [records[i], records[j]] = [records[j], records[i]];
  }

  return records;
}

function writeCsv(filePath: string, headers: string[], records: object[]): void {
  const lines = [headers.join(',')];
  for (const record of records) {
    const values = Object.values(record).map(v => {
      const str = String(v);
      // 如果包含逗号、引号或换行，需要用引号包裹
      if (str.includes(',') || str.includes('"') || str.includes('\n')) {
        return `"${str.replace(/"/g, '""')}"`;
      }
      return str;
    });
    lines.push(values.join(','));
  }
  fs.writeFileSync(filePath, '\ufeff' + lines.join('\n'), 'utf-8');
}

async function main(): Promise<void> {
  const outputDir = path.join(__dirname, '..', 'data', 'performance');
  const recordCount = 10000;

  console.log(`正在生成 ${recordCount} 条性能测试数据...`);

  // 创建输出目录
  if (!fs.existsSync(outputDir)) {
    fs.mkdirSync(outputDir, { recursive: true });
  }

  // 生成 HIS 记录
  console.log('生成 HIS 结算数据...');
  const hisRecords = generateHisRecords(recordCount);
  console.log(`生成完成，共 ${hisRecords.length} 条 HIS 记录`);

  // 生成医保回传数据
  console.log('生成医保回传数据...');
  const insuranceRecords = generateInsuranceRecords(hisRecords);
  console.log(`生成完成，共 ${insuranceRecords.length} 条医保记录`);

  // 写入 CSV
  const hisPath = path.join(outputDir, 'his_10000.csv');
  const insurancePath = path.join(outputDir, 'insurance_10000.csv');

  console.log('写入 HIS CSV...');
  writeCsv(hisPath,
    ['病历号', '项目编码', '项目名称', '数量', '金额', '医保分类', '科室', '住院天数', '入院日期', '出院日期'],
    hisRecords
  );
  console.log(`写入完成: ${hisPath}`);

  console.log('写入医保 CSV...');
  writeCsv(insurancePath,
    ['病历号', '项目编码', '项目名称', '认定数量', '认定金额', '审核状态', '扣除原因代码', '扣除金额', '备注'],
    insuranceRecords
  );
  console.log(`写入完成: ${insurancePath}`);

  // 统计差异
  let discrepancyCount = 0;
  let totalDiffAmount = 0;
  for (let i = 0; i < hisRecords.length; i++) {
    const his = hisRecords[i];
    const ins = insuranceRecords[i];
    if (his.amount !== ins.recognizedAmount) {
      discrepancyCount++;
      totalDiffAmount += (his.amount - ins.recognizedAmount);
    }
  }

  console.log('\n=== 性能测试数据统计 ===');
  console.log(`HIS 记录数: ${hisRecords.length}`);
  console.log(`医保记录数: ${insuranceRecords.length}`);
  console.log(`预期差异数: ${discrepancyCount}`);
  console.log(`预期差异总额: ¥${totalDiffAmount.toFixed(2)}`);
  console.log(`文件路径:`);
  console.log(`  HIS: ${hisPath}`);
  console.log(`  医保: ${insurancePath}`);
  console.log('============================\n');
}

main().catch(console.error);
