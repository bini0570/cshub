import { jsPDF } from 'jspdf';
import autoTable from 'jspdf-autotable';
import type { FundFlowConfig, ScenarioResult, SimulationSummary } from '../types';
import { formatCurrency, formatNumber, formatPercent } from './format';

export function buildTextSummary(
  config: FundFlowConfig,
  summary: SimulationSummary,
  scenarios: ScenarioResult[]
): string {
  const lines = [
    `FundFlow — Smart Donation Simulation Report`,
    `Campaign: ${config.campaignName || 'Untitled Campaign'}`,
    `Generated: ${new Date().toLocaleString()}`,
    `Disclaimer: Probabilistic planning simulation only — NOT guaranteed fundraising results.`,
    ``,
    `--- INPUTS ---`,
    `Target Amount: ${formatCurrency(config.targetAmount, config.currency)}`,
    `Expected Audience: ${formatNumber(config.audience)} viewers`,
    `Conversion Rate: ${formatPercent(config.conversionRate, 1)}`,
    `Donation Range: ${formatCurrency(config.minDonation, config.currency)} – ${formatCurrency(config.maxDonation, config.currency)} (${config.tiers.length} tiers)`,
    `Risk Level: ${config.isCustomDistribution ? 'Custom' : `${config.riskLevel}%`}`,
    `Simulation Runs: ${formatNumber(summary.runs)}`,
    ``,
    `--- EXPECTED VALUE (ANALYTICAL) ---`,
    `Expected Donation per Donor: ${formatCurrency(summary.expectedDonationPerDonor, config.currency, 2)}`,
    `Expected Donors: ${formatNumber(summary.expectedDonors)} (Non-donors: ${formatNumber(summary.expectedNonDonors)})`,
    `Expected Total: ${formatCurrency(summary.expectedTotal, config.currency)}`,
    `Gap vs Target: ${summary.gapToTarget >= 0 ? '+' : ''}${formatCurrency(summary.gapToTarget, config.currency)}`,
    ``,
    `--- MONTE CARLO OUTCOMES ---`,
    `Probability of Reaching Target: ${formatPercent(summary.targetProbability, 2)}`,
    `Average Simulated Total: ${formatCurrency(summary.meanTotal, config.currency)}`,
    `Median (P50): ${formatCurrency(summary.medianTotal, config.currency)}`,
    `P10 (Downside): ${formatCurrency(summary.p10, config.currency)}`,
    `P90 (Upside): ${formatCurrency(summary.p90, config.currency)}`,
    `Worst Case / Best Case: ${formatCurrency(summary.worstCase, config.currency)} / ${formatCurrency(summary.bestCase, config.currency)}`,
    ``,
    `--- TARGET REQUIREMENTS ---`,
    `Donors Needed (50% mean): ${formatNumber(summary.donorsNeededMean)} (~${formatNumber(summary.viewersNeededMean)} viewers)`,
    `Donors Needed (90% confidence): ${formatNumber(summary.donorsNeededP90)} (~${formatNumber(summary.viewersNeededP90)} viewers)`,
    `Donors Needed (95% confidence): ${formatNumber(summary.donorsNeededP95)} (~${formatNumber(summary.viewersNeededP95)} viewers)`,
    ``,
    `--- SCENARIO COMPARISON ---`,
    ...scenarios.map(
      (s) =>
        `${s.id.toUpperCase()} (${formatPercent(s.conversionRate, 1)}): Expected ${formatCurrency(s.expectedTotal, config.currency)} | Target Odds ${formatPercent(s.targetProbability, 1)}`
    ),
  ];
  return lines.join('\n');
}

export function exportSimulationCSV(
  config: FundFlowConfig,
  summary: SimulationSummary,
  scenarios: ScenarioResult[]
): void {
  const rows: string[][] = [
    ['FundFlow Simulation Report'],
    ['Campaign', config.campaignName || 'Untitled Campaign'],
    ['Generated At', new Date().toISOString()],
    ['Disclaimer', 'Simulation estimate only - not guaranteed'],
    [],
    ['Metric', 'Value'],
    ['Target Amount', `${config.targetAmount} ${config.currency}`],
    ['Expected Audience', `${config.audience}`],
    ['Conversion Rate (%)', `${config.conversionRate}`],
    ['Min Donation', `${config.minDonation} ${config.currency}`],
    ['Max Donation', `${config.maxDonation} ${config.currency}`],
    ['Risk Level (%)', config.isCustomDistribution ? 'Custom' : `${config.riskLevel}`],
    ['Simulation Runs', `${summary.runs}`],
    ['Expected Donation per Donor', summary.expectedDonationPerDonor.toFixed(2)],
    ['Expected Donors', Math.round(summary.expectedDonors).toString()],
    ['Expected Non-Donors', Math.round(summary.expectedNonDonors).toString()],
    ['Expected Total', Math.round(summary.expectedTotal).toString()],
    ['Target Probability (%)', summary.targetProbability.toFixed(2)],
    ['Simulated Mean', Math.round(summary.meanTotal).toString()],
    ['Simulated Median (P50)', Math.round(summary.medianTotal).toString()],
    ['P10', Math.round(summary.p10).toString()],
    ['P90', Math.round(summary.p90).toString()],
    ['Worst Case', Math.round(summary.worstCase).toString()],
    ['Best Case', Math.round(summary.bestCase).toString()],
    ['Donors Needed (Mean)', `${summary.donorsNeededMean}`],
    ['Viewers Needed (Mean)', `${summary.viewersNeededMean}`],
    ['Viewers Needed (90% Prob)', `${summary.viewersNeededP90}`],
    [],
    ['Donation Tier', 'Probability (%)', 'Expected Donors', 'Expected Revenue', 'Revenue Share (%)'],
    ...summary.tierBreakdown.map((t) => [
      `${t.amount}`,
      t.probability.toFixed(2),
      t.expectedDonors.toFixed(1),
      Math.round(t.expectedRevenue).toString(),
      t.revenueShare.toFixed(2),
    ]),
    [],
    ['Scenario', 'Conversion (%)', 'Expected Donors', 'Expected Total', 'Target Odds (%)', 'P10', 'P90'],
    ...scenarios.map((s) => [
      s.id,
      s.conversionRate.toFixed(1),
      Math.round(s.expectedDonors).toString(),
      Math.round(s.expectedTotal).toString(),
      s.targetProbability.toFixed(2),
      Math.round(s.p10).toString(),
      Math.round(s.p90).toString(),
    ]),
  ];

  const csv = rows
    .map((r) => r.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(','))
    .join('\n');

  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `fundflow-report-${Date.now()}.csv`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export function exportSimulationPDF(
  config: FundFlowConfig,
  summary: SimulationSummary,
  scenarios: ScenarioResult[]
): void {
  const doc = new jsPDF({ unit: 'pt', format: 'a4' });
  const pageW = doc.internal.pageSize.getWidth();

  // Header band
  doc.setFillColor(7, 13, 25);
  doc.rect(0, 0, pageW, 86, 'F');
  doc.setTextColor(52, 211, 153);
  doc.setFontSize(11);
  doc.setFont('helvetica', 'bold');
  doc.text('FUNDFLOW  |  SMART DONATION SIMULATOR', 40, 32);

  doc.setTextColor(255, 255, 255);
  doc.setFontSize(20);
  doc.text(config.campaignName || 'Fundraising Simulation Report', 40, 58);

  doc.setFontSize(9);
  doc.setFont('helvetica', 'normal');
  doc.setTextColor(180, 195, 215);
  doc.text(
    `Generated ${new Date().toLocaleString()}  •  ${formatNumber(summary.runs)} Monte Carlo runs  •  Planning estimate only (not guaranteed)`,
    40,
    74
  );

  // Key metrics table
  autoTable(doc, {
    startY: 108,
    head: [['Metric', 'Value', 'Metric', 'Value']],
    body: [
      [
        'Fundraising Target',
        formatCurrency(config.targetAmount, config.currency),
        'Target Probability',
        formatPercent(summary.targetProbability, 2),
      ],
      [
        'Expected Audience',
        formatNumber(config.audience),
        'Expected Total',
        formatCurrency(summary.expectedTotal, config.currency),
      ],
      [
        'Conversion Rate',
        formatPercent(config.conversionRate, 1),
        'Expected Avg Gift',
        formatCurrency(summary.expectedDonationPerDonor, config.currency, 2),
      ],
      [
        'Expected Donors',
        formatNumber(summary.expectedDonors),
        'Risk Profile',
        config.isCustomDistribution ? 'Custom' : `${config.riskLevel}%`,
      ],
      [
        'P10 (Downside)',
        formatCurrency(summary.p10, config.currency),
        'P90 (Upside)',
        formatCurrency(summary.p90, config.currency),
      ],
      [
        'Donors Needed (90%)',
        formatNumber(summary.donorsNeededP90),
        'Viewers Needed (90%)',
        formatNumber(summary.viewersNeededP90),
      ],
    ],
    theme: 'grid',
    headStyles: { fillColor: [16, 185, 129], textColor: [255, 255, 255], fontSize: 9 },
    bodyStyles: { fontSize: 9, textColor: [15, 23, 42] },
    alternateRowStyles: { fillColor: [243, 246, 250] },
    margin: { left: 40, right: 40 },
  });

  const yAfterSummary = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 20;

  doc.setFontSize(12);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(15, 23, 42);
  doc.text('Scenario Comparison', 40, yAfterSummary);

  autoTable(doc, {
    startY: yAfterSummary + 8,
    head: [['Scenario', 'Conversion', 'Expected Donors', 'Expected Total', 'Target Odds', 'P10 – P90']],
    body: scenarios.map((s) => [
      s.id.charAt(0).toUpperCase() + s.id.slice(1),
      formatPercent(s.conversionRate, 1),
      formatNumber(s.expectedDonors),
      formatCurrency(s.expectedTotal, config.currency),
      formatPercent(s.targetProbability, 1),
      `${formatCurrency(s.p10, config.currency)} – ${formatCurrency(s.p90, config.currency)}`,
    ]),
    theme: 'striped',
    headStyles: { fillColor: [13, 22, 40], textColor: [255, 255, 255], fontSize: 9 },
    bodyStyles: { fontSize: 8.5, textColor: [15, 23, 42] },
    margin: { left: 40, right: 40 },
  });

  const yAfterScenarios = (doc as unknown as { lastAutoTable: { finalY: number } }).lastAutoTable.finalY + 20;

  doc.setFontSize(12);
  doc.setFont('helvetica', 'bold');
  doc.setTextColor(15, 23, 42);
  doc.text('Donation Tier Breakdown', 40, yAfterScenarios);

  autoTable(doc, {
    startY: yAfterScenarios + 8,
    head: [['Tier Amount', 'Probability', 'Expected Donors', 'Expected Revenue', 'Revenue Share']],
    body: summary.tierBreakdown.map((t) => [
      formatCurrency(t.amount, config.currency),
      formatPercent(t.probability, 2),
      formatNumber(t.expectedDonors, 1),
      formatCurrency(t.expectedRevenue, config.currency),
      formatPercent(t.revenueShare, 1),
    ]),
    theme: 'striped',
    headStyles: { fillColor: [13, 22, 40], textColor: [255, 255, 255], fontSize: 9 },
    bodyStyles: { fontSize: 8.5, textColor: [15, 23, 42] },
    margin: { left: 40, right: 40 },
  });

  // Footer disclaimer
  const pageH = doc.internal.pageSize.getHeight();
  doc.setFontSize(8);
  doc.setTextColor(100, 116, 139);
  doc.text(
    'Disclaimer: FundFlow is a simulation and planning calculator. Outcomes are probabilistic and NOT guaranteed.',
    40,
    pageH - 28
  );

  doc.save(`fundflow-report-${Date.now()}.pdf`);
}
