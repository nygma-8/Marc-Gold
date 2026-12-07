export type ChannelRegime = 'RATES_HEADWIND' | 'SAFE_HAVEN_TAILWIND' | 'MIXED_TUG_OF_WAR';
export type ChannelGoldBias = 'Bearish Pressure' | 'Bullish Support' | 'Two-Way / Selective';

export interface ChannelClassification {
  regime: ChannelRegime;
  gold_bias: ChannelGoldBias;
  summary: string;
  yield_delta_bps: number;
  dxy_delta: number;
}

export type CotRegime = 'CROWDED_LONG' | 'LIGHT_OR_SHORT' | 'BALANCED';

export interface CotAssessment {
  regime: CotRegime;
  risk_profile: string;
  summary: string;
  managed_money_longs: number;
  managed_money_shorts: number;
  open_interest: number;
  net_managed_money: number;
  net_pct_oi: number;
  long_short_ratio: number;
}

export function classifyMacroChannel(input: {
  prevRealYieldPct: number;
  currRealYieldPct: number;
  prevDxy: number;
  currDxy: number;
  prevBrent?: number | null;
  currBrent?: number | null;
  yieldThresholdBps?: number;
  dxyThreshold?: number;
}): ChannelClassification {
  const yieldThreshold = input.yieldThresholdBps ?? 5.0;
  const dxyThreshold = input.dxyThreshold ?? 0.25;
  const yieldDeltaBps = Number(
    ((input.currRealYieldPct - input.prevRealYieldPct) * 100.0).toFixed(2)
  );
  const dxyDelta = Number((input.currDxy - input.prevDxy).toFixed(3));

  let brentSpiked = false;
  if (
    typeof input.prevBrent === 'number' &&
    typeof input.currBrent === 'number' &&
    input.prevBrent > 0
  ) {
    brentSpiked = ((input.currBrent - input.prevBrent) / input.prevBrent) * 100.0 >= 1.5;
  }

  const ratesRising = yieldDeltaBps >= yieldThreshold || dxyDelta >= dxyThreshold;
  const ratesEasing = yieldDeltaBps <= -yieldThreshold && dxyDelta <= -dxyThreshold;

  if (ratesRising && brentSpiked) {
    return {
      regime: 'RATES_HEADWIND',
      gold_bias: 'Bearish Pressure',
      summary:
        'Energy/geopolitical move coincided with rising real yields or DXY; rates channel overriding safe-haven bid.',
      yield_delta_bps: yieldDeltaBps,
      dxy_delta: dxyDelta,
    };
  }

  if (ratesRising) {
    return {
      regime: 'RATES_HEADWIND',
      gold_bias: 'Bearish Pressure',
      summary: 'Higher real yields or firmer DXY raised opportunity cost for non-yielding gold.',
      yield_delta_bps: yieldDeltaBps,
      dxy_delta: dxyDelta,
    };
  }

  if (ratesEasing) {
    return {
      regime: 'SAFE_HAVEN_TAILWIND',
      gold_bias: 'Bullish Support',
      summary: 'Real yields eased alongside a softer DXY, reducing rate drag and supporting gold.',
      yield_delta_bps: yieldDeltaBps,
      dxy_delta: dxyDelta,
    };
  }

  return {
    regime: 'MIXED_TUG_OF_WAR',
    gold_bias: 'Two-Way / Selective',
    summary: 'Cross-currents mixed; wait for yield, DXY, and session-close confirmation.',
    yield_delta_bps: yieldDeltaBps,
    dxy_delta: dxyDelta,
  };
}

export function evaluateCotPositioning(input: {
  managedMoneyLongs: number;
  managedMoneyShorts: number;
  openInterest: number;
  crowdedPctOi?: number;
  lightPctOi?: number;
}): CotAssessment {
  const {
    managedMoneyLongs,
    managedMoneyShorts,
    openInterest,
    crowdedPctOi = 25.0,
    lightPctOi = 10.0,
  } = input;

  if (managedMoneyLongs < 0 || managedMoneyShorts < 0) {
    throw new Error('Managed Money longs and shorts must be non-negative.');
  }
  if (openInterest <= 0) {
    throw new Error('Open interest must be strictly positive.');
  }

  const netMm = Math.round(managedMoneyLongs) - Math.round(managedMoneyShorts);
  const netPctOi = Number(((netMm / openInterest) * 100.0).toFixed(2));
  const lsRatio = Number(
    (managedMoneyShorts > 0 ? managedMoneyLongs / managedMoneyShorts : managedMoneyLongs).toFixed(
      2
    )
  );

  if (netPctOi >= crowdedPctOi) {
    return {
      regime: 'CROWDED_LONG',
      risk_profile: 'Liquidation Risk',
      summary: `Managed Money net longs at +${netMm.toLocaleString()} (${netPctOi.toFixed(2)}% of OI); extreme net longs raise liquidation risk on hawkish shocks.`,
      managed_money_longs: Math.round(managedMoneyLongs),
      managed_money_shorts: Math.round(managedMoneyShorts),
      open_interest: Math.round(openInterest),
      net_managed_money: netMm,
      net_pct_oi: netPctOi,
      long_short_ratio: lsRatio,
    };
  }

  if (netPctOi <= lightPctOi) {
    return {
      regime: 'LIGHT_OR_SHORT',
      risk_profile: 'Upside Squeeze Room',
      summary: `Managed Money net positioning at ${netMm >= 0 ? '+' : ''}${netMm.toLocaleString()} (${netPctOi.toFixed(2)}% of OI); light positioning leaves room for upside squeezes if macro shifts.`,
      managed_money_longs: Math.round(managedMoneyLongs),
      managed_money_shorts: Math.round(managedMoneyShorts),
      open_interest: Math.round(openInterest),
      net_managed_money: netMm,
      net_pct_oi: netPctOi,
      long_short_ratio: lsRatio,
    };
  }

  return {
    regime: 'BALANCED',
    risk_profile: 'Moderate / Two-Way',
    summary: `Managed Money net longs at +${netMm.toLocaleString()} (${netPctOi.toFixed(2)}% of OI); balanced futures positioning without extreme crowding.`,
    managed_money_longs: Math.round(managedMoneyLongs),
    managed_money_shorts: Math.round(managedMoneyShorts),
    open_interest: Math.round(openInterest),
    net_managed_money: netMm,
    net_pct_oi: netPctOi,
    long_short_ratio: lsRatio,
  };
}
