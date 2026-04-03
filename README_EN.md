# Medicare Reconciliation Appeal Generator

[![npm version](https://img.shields.io/npm/v/medicare-reconciliation-appeal-generator)](https://www.npmjs.com/package/medicare-reconciliation-appeal-generator)
[![License: MIT](https://img.shields.io/npm/l/medicare-reconciliation-appeal-generator)](https://opensource.org/licenses/MIT)
[![Node.js Version](https://img.shields.io/node/v/medicare-reconciliation-appeal-generator)](https://nodejs.org/)

## Project Overview

Medicare Reconciliation Appeal Generator is a CLI tool designed for hospital medical insurance office and IT department staff.

Input HIS settlement data CSV and insurance platform return CSV, automatically detect line-by-line differences, classify attributions, and generate structured appeal material drafts. Output includes CLI summary and HTML difference report, helping the medical insurance office efficiently complete monthly reconciliation appeals.

## Core Features

- **Difference Detection**: Correlate two tables by medical record number + item code, detecting amount differences, quantity differences, and audit status differences
- **Attribution Classification**: Based on YAML rule configuration, automatically match difference types with attribution reasons (missing drug code mapping, missing procedure item mapping, indication-limited medication, etc.)
- **Appeal Material Generation**: Generate structured Markdown appeal materials, summarized by medical record number, with field-by-field comparison support
- **HTML Difference Report**: Generate readable HTML report with summary statistics, difference details, and expandable appeal drafts

## Tech Stack

- **Node.js / TypeScript**: Type-safe, compiled to JavaScript
- **csv-parse**: CSV file parsing
- **js-yaml**: YAML rule configuration parsing
- **cli-progress**: Processing progress bar
- **chalk**: Colored CLI output

## Project Structure

```
medicare-reconciliation-appeal-generator/
├── src/                    # TypeScript source code
├── config/                 # YAML rule configuration
├── data/
│   └── sample/            # Sample data
├── templates/             # Appeal material templates
├── dist/                  # Compiled output
├── .gitignore
├── README.md
├── package.json
└── tsconfig.json
```

## Installation

```bash
# Clone project
git clone <repository-url>
cd medicare-reconciliation-appeal-generator

# Install dependencies
npm install

# Compile TypeScript
npm run build
```

## Usage

### Basic Usage

```bash
npm start -- --his data/sample/his_settlement_sample.csv --insurance data/sample/insurance_reconciliation_sample.csv --output ./output --format both
```

### Command Line Arguments

| Argument | Description | Required | Default |
|----------|-------------|----------|---------|
| `--his <path>` | HIS settlement data CSV path | Yes | - |
| `--insurance <path>` | Insurance platform return CSV path | Yes | - |
| `--output <path>` | Output directory | No | `./output` |
| `--format <type>` | Output format: `cli`/`html`/`both` | No | `both` |
| `--rules <path>` | Attribution rules YAML path | No | `./config/attribution-rules.yaml` |
| `--field-map <path>` | CSV field mapping config file path | No | - |
| `--dry-run` | Parse and detect only, no report generation | No | `false` |
| `--verbose` | Show detailed processing logs | No | `false` |

### Environment Variable Configuration

The tool supports setting default configuration via `.env` file to simplify repeated usage.

#### Configuration Priority

Command line arguments > Environment variables > Default values

#### .env.example Example

Copy `.env.example` in the project root to `.env` and fill in actual values:

```bash
cp .env.example .env
```

#### Supported Environment Variables

| Environment Variable | Description | Default |
|---------------------|-------------|---------|
| `MEDICARE_RULES_PATH` | Attribution rules YAML file path | `./config/attribution-rules.yaml` |
| `MEDICARE_OUTPUT_DIR` | Default output directory | `./output` |
| `MEDICARE_DEFAULT_FORMAT` | Default output format: `cli`/`html`/`both` | `both` |
| `MEDICARE_FIELD_MAP` | Default field mapping JSON file path | - |
| `MEDICARE_BATCH_OUTPUT` | Default batch appeal material HTML export path | - |
| `MEDICARE_VERBOSE` | Enable verbose logging | `false` |
| `MEDICARE_DRY_RUN` | Enable dry-run mode | `false` |

#### Example .env Configuration

```bash
MEDICARE_RULES_PATH=./config/attribution-rules.yaml
MEDICARE_OUTPUT_DIR=./output
MEDICARE_DEFAULT_FORMAT=both
MEDICARE_VERBOSE=false
MEDICARE_DRY_RUN=false
```

### CSV Input Format

#### HIS Settlement Data (his_settlement_sample.csv)

| Field | Description | Example |
|-------|-------------|---------|
| 病历号 | Patient unique identifier | A001 |
| 项目编码 | Billing item code | YP001 |
| 项目名称 | Billing item name | Amoxicillin Capsules |
| 数量 | Billing quantity | 2 |
| 金额 | Billing amount | 45.00 |
| 医保分类 | Insurance category | Class A |
| 科室 | Billing department | Internal Medicine |
| 住院天数 | Length of stay | 5 |
| 入院日期 | Admission date | 2026-01-01 |
| 出院日期 | Discharge date | 2026-01-05 |

#### Insurance Return Data (insurance_reconciliation_sample.csv)

| Field | Description | Example |
|-------|-------------|---------|
| 病历号 | Patient unique identifier | A001 |
| 项目编码 | Item code | YP001 |
| 项目名称 | Item name | Amoxicillin Capsules |
| 认定数量 | Recognized quantity | 2 |
| 认定金额 | Recognized amount | 40.00 |
| 审核状态 | Audit result | Approved |
| 扣除原因代码 | Difference reason code | E001 |
| 扣除金额 | Deducted amount | 5.00 |
| 备注 | Additional notes | - |

### YAML Rule Configuration

Attribution rules are configured in `config/attribution-rules.yaml`, supporting matching by deduction reason codes or amount difference patterns.

#### Built-in Attribution Categories

| Category ID | Name | Description |
|-------------|------|-------------|
| DRUG_CODE_MAPPING_MISSING | Missing Drug Code Mapping | HIS drug code not mapped with insurance catalog |
| PROCEDURE_CODE_MAPPING_MISSING | Missing Procedure Item Mapping | Procedure item code not mapped |
| DRUG_INDICATION_LIMITED | Indication-Limited Medication | Medication does not meet insurance payment indication restrictions |
| BILLING_LEVEL_MISMATCH | Billing Level Difference | Billing item level inconsistent with insurance catalog requirements |
| BED_DAYS_MISMATCH | Bed Fee Settlement Days Difference | Bed fee billing days inconsistent with insurance-recognized hospital days |
| MATERIAL_CODE_MAPPING_MISSING | Missing Material Code Mapping | Medical consumable code not mapped with insurance catalog |
| DIAGNOSIS_BILLING_MISMATCH | Diagnosis and Billing Item Mismatch | Billing item inconsistent with patient diagnosis or payment conditions |
| DUPLICATE_BILLING | Duplicate Billing | Same item billed multiple times or package items charged repeatedly |
| INFANT_PRICING_MISMATCH | Infant Pricing Standard Difference | Pediatric items not billed according to insurance special payment standards |
| OTHER_MISC | Other Differences | Catch-all category (quantity differences, data transmission errors, etc.) |

#### How to Extend Attribution Categories

Step 1: Add a new category to the `attributionCategories` array in `config/attribution-rules.yaml`:

```yaml
  - id: YOUR_NEW_CATEGORY_ID      # Unique ID, English underscore naming
    name: Your New Category Name  # Chinese display name
    description: |                # Category description (optional)
      Detailed description of this difference type's characteristics and causes
    reasonTemplate: |            # Reason template in appeal material
      Item 「{itemName}」(code: {itemCode})
      HIS settlement {hisAmount} yuan, insurance recognized {recognizedAmount} yuan, difference {diffAmount} yuan.
      Specific reason explanation...
    typicalIndicators:           # Matching indicators (at least one required)
      rejectionCodes:            # Exact match of deduction reason codes
        - "Code1"
        - "Code2"
      amountPatterns:            # Amount difference patterns (optional)
        - diffAmountGreaterThanZero: true
      itemNamePatterns:           # Item name patterns (optional)
        - contains: ["Keyword1", "Keyword2"]
    suggestedAppealAngle: |      # Suggested appeal angle
      Focus on explaining during appeal...
```

Step 2: Restart the tool, new category takes effect automatically.

#### Available Variable Placeholders

The following placeholders can be used in `reasonTemplate` and `suggestedAppealAngle`:

| Placeholder | Description |
|-------------|-------------|
| `{itemCode}` | Item code |
| `{itemName}` | Item name |
| `{hisAmount}` | HIS settlement amount |
| `{recognizedAmount}` | Insurance recognized amount |
| `{diffAmount}` | Difference amount |
| `{patientId}` | Medical record number |
| `{department}` | Department |
| `{insuranceCategory}` | Insurance category |
| `{rejectionCode}` | Deduction reason code |

#### Regional Adaptation

Different provincial/municipal insurance bureaus may have slightly different deduction reason code systems. To adapt to local insurance bureau rules:

1. Adjust the code list in `typicalIndicators.rejectionCodes`
2. Refer to the official audit rule documents published by the local insurance bureau
3. Use `--rules <path>` to specify a custom rules file

#### Rule Matching Priority

Matching is performed in the following priority order, first match wins:

1. **Exact Deduction Reason Code Match**: Priority match of reason codes configured in `rejectionCodes`
2. **Item Name + Insurance Category Pattern Match**: Combined match of `itemNamePatterns` and `insuranceCategory`
3. **Amount Difference Pattern Match**: Match by `amountPatterns` amount characteristics
4. **Fallback**: Marked as `OTHER_MISC` when no match is found

## Output Description

### CLI Summary

Colored output, printed directly to terminal, including:

- Total difference count, count and percentage by type (ASCII bar chart)
- Total amount difference
- Top N (default 3) records with largest amount differences highlighted
- Processing priority suggestions by attribution type

### HTML Difference Report

Path: `dist/report.html`

Contains:

- **Summary Statistics Area**: Total differences, counts by type, total amount difference (SVG pie chart + CSS bar chart)
- **Difference Detail Table**: Sortable by column, medical record number, item name, difference type, amount, etc.
- **Expandable Appeal Drafts**: Click each row to expand and view the complete appeal material draft for that difference

> **Note**: `dist/` is the compiled output directory, automatically generated after running `npm run build`. During actual execution, the HTML report is output to the directory specified by the `--output` parameter.

### Appeal Material Markdown

Path: `templates/generated-appeals/`

- Generate separate Markdown files by medical record number (e.g., `appeal-A001.md`)
- Each file contains: appeal description header, medical record summary table, line-by-line difference details (attribution reason + field comparison), signature section
- Files are drafts and require manual verification before submission

### Output Directory Structure (Example)

```
output/
├── report.html              # HTML difference report
└── appeals/                 # Appeal materials directory (configurable)
    ├── appeal-A001.md       # Appeal material for medical record A001
    ├── appeal-A002.md
    └── ...
```

### Complete Output Example

```bash
npm start -- \
  --his data/sample/his_settlement_sample.csv \
  --insurance data/sample/insurance_reconciliation_sample.csv \
  --output ./output \
  --format both
```

Expected output:

```
✔ Completed: Parsing HIS settlement data (20 records)
✔ Completed: Parsing insurance return data (20 records)
✔ Completed: Detecting differences (9 differences)
✔ Completed: Attribution classification (9 attributed)

========================================
   Medicare Reconciliation Appeal Generator
========================================

📊 Difference Statistics Summary
────────────────────────────────────────
Total differences: 9
💰 Total amount difference: ¥285.00

Distribution by type:
  Missing Drug Code Mapping     ████████████  5 (55.6%)
  Missing Procedure Mapping      ████          2 (22.2%)
  Indication-Limited Medication  ██            1 (11.1%)
  Other Differences              ██            1 (11.1%)

💡 Processing Suggestions
────────────────────────────────────────
Missing Drug Code Mapping has the highest proportion (55.6%),
suggest contacting IT department to supplement the mapping table before submitting appeal.

📁 Output Files
────────────────────────────────────────
HTML Report: ./output/report.html
Appeal Materials: ./templates/generated-appeals/

✨ Done! Total time: 1.23s
```

## FAQ

**Q: What if CSV field names don't match the example?**
A: Use `--field-map` parameter to specify a field mapping configuration file, or configure default mapping in `.env`.

**Q: Can appeal materials be submitted directly?**
A: Generated appeal materials are drafts and require manual verification before submission. This tool does not assume responsibility for appeal results.

## Contributing

Contributions welcome! The main way to extend this project is by adding new attribution categories.

### Adding New Attribution Categories

Step 1: Add a new category to the `attributionCategories` array in `config/attribution-rules.yaml`:

```yaml
  - id: YOUR_NEW_CATEGORY_ID      # Unique ID, English underscore naming
    name: Your New Category Name  # Chinese display name
    description: |                # Category description (optional)
      Detailed description of this difference type's characteristics and causes
    reasonTemplate: |            # Reason template in appeal material
      Item 「{itemName}」(code: {itemCode})
      HIS settlement {hisAmount} yuan, insurance recognized {recognizedAmount} yuan, difference {diffAmount} yuan.
      Specific reason explanation...
    typicalIndicators:           # Matching indicators (at least one required)
      rejectionCodes:            # Exact match of deduction reason codes
        - "Code1"
        - "Code2"
      amountPatterns:            # Amount difference patterns (optional)
        - diffAmountGreaterThanZero: true
      itemNamePatterns:           # Item name patterns (optional)
        - contains: ["Keyword1", "Keyword2"]
    suggestedAppealAngle: |      # Suggested appeal angle
      Focus on explaining during appeal...
```

Step 2: Restart the tool, new category takes effect automatically.

For detailed available variable placeholders and rule matching priority, refer to the "YAML Rule Configuration" section above.

### Submission Process

1. Fork this project
2. Create a feature branch (`git checkout -b feature/amazing-feature`)
3. Commit your changes (`git commit -m 'Add some amazing feature'`)
4. Push to the branch (`git push origin feature/amazing-feature`)
5. Create a Pull Request

## Disclaimer

Appeal materials generated by this tool are drafts and require manual verification before submission. This tool does not assume responsibility for appeal results. Using this tool indicates agreement to this disclaimer.

## License

MIT License

---

## Support the Author

If you find this project helpful, feel free to buy me a coffee! ☕

![Buy Me a Coffee](buymeacoffee.png)

**Buy me a coffee (crypto)**

| Chain | Address |
|-------|---------|
| BTC | `bc1qc0f5tv577z7yt59tw8sqaq3tey98xehy32frzd` |
| ETH / USDT | `0x3b7b6c47491e4778157f0756102f134d05070704` |
| SOL | `6Xuk373zc6x6XWcAAuqvbWW92zabJdCmN3CSwpsVM6sd` |
