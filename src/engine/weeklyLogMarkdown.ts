export interface WeeklyLogExportInput {
  weekOf: string;
  sundayChecked: boolean;
  sundayNotes: string;
  fedChecked: boolean;
  fedNotes: string;
  dailyChecked: boolean;
  dailyNotes: string;
  reactionChecked: boolean;
  reactionNotes: string;
  fridayChecked: boolean;
  fridayNotes: string;
  verdict: string;
  thesis: string;
}

export function formatWeeklyLogMarkdownData(log: WeeklyLogExportInput): string {
  const check = (done: boolean) => (done ? '[x]' : '[ ]');
  return [
    `# MARC Gold Weekly Macro Research Log — Week of ${log.weekOf}`,
    '',
    `**Weekly Verdict:** ${log.verdict}`,
    `**Thesis Summary:** ${log.thesis.trim() || '_Not recorded yet_'}`,
    '',
    '## Weekly Verification Checklist',
    `- ${check(log.sundayChecked)} **Sunday Baseline:** ${log.sundayNotes || '_No notes_'}`,
    `- ${check(log.fedChecked)} **Fed & Calendar:** ${log.fedNotes || '_No notes_'}`,
    `- ${check(log.dailyChecked)} **Daily Session Check:** ${log.dailyNotes || '_No notes_'}`,
    `- ${check(log.reactionChecked)} **Release Reaction (15–30m+):** ${log.reactionNotes || '_No notes_'}`,
    `- ${check(log.fridayChecked)} **Friday Audit (CFTC COT 3:30 p.m. ET):** ${log.fridayNotes || '_No notes_'}`,
    '',
    '## Primary Reference Sources',
    '- FRED DFII10 (10Y TIPS Real Yield): https://fred.stlouisfed.org/series/DFII10',
    '- FRED DFF (Effective Federal Funds Rate): https://fred.stlouisfed.org/series/DFF',
    '- Federal Reserve FOMC Calendar & Statements: https://www.federalreserve.gov/monetarypolicy/fomccalendars.htm',
    '- CFTC Disaggregated Commitments of Traders: https://www.cftc.gov/MarketReports/CommitmentsofTraders/index.htm',
    '- BLS (CPI/NFP) & BEA (PCE/GDP): https://www.bls.gov/ | https://www.bea.gov/',
    '- World Gold Council Research: https://www.gold.org/',
    '',
  ].join('\n');
}
